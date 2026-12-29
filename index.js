(function (exports) {
  "use strict";

  var patches = [];
  var giftAssetIds = new Set();
  var giftComponents = new Set();
  var seenGiftProps = [];
  var recentPresses = [];

  function toast(msg) {
    try {
      if (vendetta && vendetta.ui && vendetta.ui.toasts && vendetta.ui.toasts.showToast) {
        vendetta.ui.toasts.showToast(String(msg));
      }
    } catch (e) {}
  }

  function copyDebug(trigger, extra) {
    try {
      var payload = JSON.stringify({
        trigger: trigger,
        extra: extra,
        assets: Array.from(giftAssetIds).slice(0, 10),
        props: seenGiftProps.slice(0, 20),
        presses: recentPresses.slice(-5)
      });
      var cb =
        (vendetta.metro && vendetta.metro.common && vendetta.metro.common.clipboard) ||
        (vendetta.metro && vendetta.metro.common && vendetta.metro.common.ReactNative && vendetta.metro.common.ReactNative.Clipboard);
      if (cb && typeof cb.setString === "function") {
        cb.setString(payload);
        toast("Fixcord v7: Copied debug to clipboard");
      } else {
        toast("Fixcord v7: " + payload.slice(0, 100));
      }
    } catch (e) {}
  }

  function isGiftText(val) {
    if (typeof val !== "string" || val.length < 4) return false;
    var s = val.toLowerCase();
    return s.indexOf("gift") !== -1 || s.indexOf("present") !== -1;
  }

  function inspectProps(type, props) {
    if (!props || typeof props !== "object") return { hide: false, props: props };

    if (giftComponents.size > 0) {
      if (giftComponents.has(type)) return { hide: true, props: props };
      if (props.icon && (giftComponents.has(props.icon) || (props.icon.type && giftComponents.has(props.icon.type)))) {
        return { hide: true, props: props };
      }
    }

    if (giftAssetIds.size > 0) {
      if (typeof props.source === "number" && giftAssetIds.has(props.source)) return { hide: true, props: props };
      if (typeof props.icon === "number" && giftAssetIds.has(props.icon)) return { hide: true, props: props };
    }

    if (
      isGiftText(props.accessibilityLabel) ||
      isGiftText(props["aria-label"]) ||
      isGiftText(props.testID) ||
      isGiftText(props.accessibilityHint)
    ) {
      return { hide: true, props: props };
    }

    var cloned = null;
    for (var k in props) {
      if (k.indexOf("Gift") !== -1 || k.indexOf("gift") !== -1) {
        var lk = k.toLowerCase();
        var val = props[k];
        if (seenGiftProps.length < 30 && seenGiftProps.indexOf(k) === -1) {
          seenGiftProps.push(k + ":" + typeof val);
        }
        if (typeof val === "boolean") {
          var target = lk.indexOf("hide") !== -1 || lk.indexOf("disable") !== -1;
          if (val !== target) {
            if (!cloned) cloned = Object.assign({}, props);
            cloned[k] = target;
          }
        }
      }
    }

    if (typeof props.onPress === "function" && !props.onPress.__fixcord) {
      var orig = props.onPress;
      var wrapped = function () {
        try {
          var tName =
            typeof type === "string"
              ? type
              : (type && (type.displayName || type.name || (type.type && (type.type.displayName || type.type.name)))) || "anon";
          recentPresses.push({
            t: tName,
            lbl: props.accessibilityLabel || props["aria-label"] || props.label || null,
            id: props.testID || null,
            icon: typeof props.icon === "number" ? props.icon : (props.icon && (props.icon.displayName || props.icon.name)) || null,
            src: typeof props.source === "number" ? props.source : null,
            keys: Object.keys(props).slice(0, 10)
          });
          if (recentPresses.length > 8) recentPresses.shift();
        } catch (e) {}
        return orig.apply(this, arguments);
      };
      wrapped.__fixcord = true;
      if (!cloned) cloned = Object.assign({}, props);
      cloned.onPress = wrapped;
    }

    return { hide: false, props: cloned || props };
  }

  exports.default = {
    onLoad: function () {
      try {
        var metro = vendetta.metro;
        var patcher = vendetta.patcher;
        var React = metro.common.React;
        var FluxDispatcher = metro.common.FluxDispatcher;

        // 1. Collect all numeric gift asset IDs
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

        // 3. Patch jsx / jsxs runtimes & React.createElement
        var hookedJsx = 0;
        try {
          var runtimes = metro.findAll(function (m) {
            return m && typeof m.jsx === "function" && typeof m.jsxs === "function";
          });
          for (var r = 0; r < runtimes.length; r++) {
            ["jsx", "jsxs"].forEach(function (fn) {
              patches.push(
                patcher.instead(fn, runtimes[r], function (args, orig) {
                  var res = inspectProps(args[0], args[1]);
                  if (res.hide) return null;
                  if (res.props !== args[1]) args[1] = res.props;
                  return orig.apply(this, args);
                })
              );
              hookedJsx++;
            });
          }
        } catch (e) {}

        if (React && typeof React.createElement === "function") {
          patches.push(
            patcher.instead("createElement", React, function (args, orig) {
              var res = inspectProps(args[0], args[1]);
              if (res.hide) return null;
              if (res.props !== args[1]) args[1] = res.props;
              return orig.apply(this, args);
            })
          );
          hookedJsx++;
        }

        // 4. Snitch on gift sheet/modal opens if it still appears
        try {
          var ActionSheet = metro.findByProps("openLazy", "hideActionSheet");
          if (ActionSheet && typeof ActionSheet.openLazy === "function") {
            patches.push(
              patcher.before("openLazy", ActionSheet, function (args) {
                var key = String(args[1] || "");
                if (key.toLowerCase().indexOf("gift") !== -1) copyDebug("openLazy", key);
              })
            );
          }
        } catch (e) {}

        try {
          if (FluxDispatcher && typeof FluxDispatcher.dispatch === "function") {
            patches.push(
              patcher.before("dispatch", FluxDispatcher, function (args) {
                var t = String((args[0] && args[0].type) || "");
                if (t.indexOf("GIFT") !== -1) copyDebug("dispatch", t);
              })
            );
          }
        } catch (e) {}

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

        toast("Fixcord v7 ON (" + giftAssetIds.size + "a/" + giftComponents.size + "c/" + hookedJsx + "j)");
      } catch (err) {
        toast("Fixcord v7 ERR: " + (err && err.message ? err.message : err));
      }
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
