(function (exports) {
  "use strict";

  var patches = [];
  var giftAssetIds = new Set();
  var giftComponents = new Set();

  function EmptyNode() {
    return null;
  }

  function isGiftText(val) {
    if (typeof val !== "string" || val.length < 4 || val.length > 40) return false;
    var s = val.toLowerCase().trim();
    return (
      s === "gift" ||
      s === "send a gift" ||
      s === "gift nitro" ||
      s === "open gift" ||
      s.indexOf("chat_input_gift") !== -1 ||
      s.indexOf("gift_button") !== -1 ||
      s.indexOf("giftbutton") !== -1
    );
  }

  function isSettingsRow(props) {
    return !!(
      props.leading !== undefined ||
      props.trailing !== undefined ||
      props.subLabel !== undefined ||
      props.arrow !== undefined ||
      props.variant === "danger"
    );
  }

  function shouldHideElement(type, props) {
    if (!props || typeof props !== "object") return false;
    if (type === EmptyNode) return false;
    if (isSettingsRow(props)) return false;

    if (giftComponents.size > 0) {
      if (giftComponents.has(type)) return true;
      if (
        props.icon &&
        (giftComponents.has(props.icon) ||
          (typeof props.icon === "object" && props.icon.type && giftComponents.has(props.icon.type)))
      ) {
        return true;
      }
    }

    if (giftAssetIds.size > 0) {
      if (typeof props.source === "number" && giftAssetIds.has(props.source)) return true;
      if (typeof props.icon === "number" && giftAssetIds.has(props.icon)) return true;
    }

    if (
      isGiftText(props.accessibilityLabel) ||
      isGiftText(props["aria-label"]) ||
      isGiftText(props.testID)
    ) {
      return true;
    }

    return false;
  }

  function mutateGiftBoolProps(props) {
    if (!props || typeof props !== "object") return props;
    var cloned = null;
    for (var k in props) {
      if (k.indexOf("Gift") !== -1 || k.indexOf("gift") !== -1) {
        var val = props[k];
        if (typeof val === "boolean") {
          var lk = k.toLowerCase();
          var target = lk.indexOf("hide") !== -1 || lk.indexOf("disable") !== -1;
          if (val !== target) {
            if (!cloned) cloned = Object.assign({}, props);
            cloned[k] = target;
          }
        }
      }
    }
    return cloned || props;
  }

  exports.default = {
    onLoad: function () {
      try {
        var metro = vendetta.metro;
        var patcher = vendetta.patcher;
        var React = metro.common.React;

        // 1. Collect numeric gift asset IDs
        try {
          var assetsApi = vendetta.ui && vendetta.ui.assets;
          if (assetsApi) {
            var all = typeof assetsApi.all === "function" ? assetsApi.all() : assetsApi.all;
            if (all) {
              var list = all instanceof Map ? Array.from(all.values()) : Object.values(all);
              for (var i = 0; i < list.length; i++) {
                var a = list[i];
                if (a && typeof a.name === "string" && a.name.toLowerCase().indexOf("gift") !== -1) {
                  giftAssetIds.add(a.id);
                }
              }
            }
          }
        } catch (e) {}

        // 2. Collect Visual Refresh GiftIcon components
        try {
          var iconMods = metro.findAll(function (m) {
            return m && typeof m === "object" && (m.GiftIcon || m.NitroGiftIcon);
          });
          for (var j = 0; j < iconMods.length; j++) {
            var mod = iconMods[j];
            var keys = Object.keys(mod);
            for (var k = 0; k < keys.length; k++) {
              var key = keys[k];
              var lk = key.toLowerCase();
              if (lk.indexOf("gift") !== -1 && lk.indexOf("icon") !== -1 && mod[key]) {
                giftComponents.add(mod[key]);
              }
            }
          }
        } catch (e) {}

        // 3. Patch jsx / jsxs — always return a valid React element (EmptyNode), never null
        try {
          var runtimes = metro.findAll(function (m) {
            return m && typeof m.jsx === "function" && typeof m.jsxs === "function";
          });
          for (var r = 0; r < runtimes.length; r++) {
            ["jsx", "jsxs"].forEach(function (fn) {
              patches.push(
                patcher.instead(fn, runtimes[r], function (args, orig) {
                  var type = args[0];
                  var props = args[1];
                  if (shouldHideElement(type, props)) {
                    return orig.call(this, EmptyNode, {}, args[2]);
                  }
                  var nextProps = mutateGiftBoolProps(props);
                  if (nextProps !== props) {
                    args[1] = nextProps;
                  }
                  return orig.apply(this, args);
                })
              );
            });
          }
        } catch (e) {}

        // 4. Patch React.createElement — always return a valid React element (EmptyNode), never null
        if (React && typeof React.createElement === "function") {
          patches.push(
            patcher.instead("createElement", React, function (args, orig) {
              var type = args[0];
              var props = args[1];
              if (shouldHideElement(type, props)) {
                return orig.call(
                  this,
                  EmptyNode,
                  props && props.key !== undefined ? { key: props.key } : null
                );
              }
              var nextProps = mutateGiftBoolProps(props);
              if (nextProps !== props) {
                args[1] = nextProps;
              }
              return orig.apply(this, args);
            })
          );
        }

        // 5. Hide Quests & Nitro Upsells
        try {
          var QuestsStore = metro.findByStoreName && metro.findByStoreName("QuestsStore");
          if (QuestsStore && typeof QuestsStore.getQuest === "function") {
            patches.push(patcher.instead("getQuest", QuestsStore, function () { return undefined; }));
          }
        } catch (e) {}

        try {
          var UpsellActions = metro.findByProps("openPremiumUpsellModal", "showUpsellModal");
          if (UpsellActions) {
            ["openPremiumUpsellModal", "showUpsellModal", "openUpsellModal"].forEach(function (fn) {
              if (typeof UpsellActions[fn] === "function") {
                patches.push(patcher.instead(fn, UpsellActions, function () {}));
              }
            });
          }
        } catch (e) {}
      } catch (err) {}
    },

    onUnload: function () {
      for (var i = 0; i < patches.length; i++) {
        try {
          patches[i]();
        } catch (e) {}
      }
      patches.length = 0;
    }
  };

  return exports;
})({})
