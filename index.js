(function (exports) {
  "use strict";

  var patches = [];
  var giftAssetIds = new Set();
  var giftComponents = new Set();
  var HIDDEN_STYLE = {
    display: "none",
    width: 0,
    height: 0,
    minWidth: 0,
    minHeight: 0,
    margin: 0,
    marginHorizontal: 0,
    marginVertical: 0,
    padding: 0,
    paddingHorizontal: 0,
    paddingVertical: 0,
    opacity: 0,
    overflow: "hidden"
  };

  function toast(msg) {
    try {
      if (vendetta && vendetta.ui && vendetta.ui.toasts && vendetta.ui.toasts.showToast) {
        vendetta.ui.toasts.showToast(String(msg));
      }
    } catch (e) {}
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
      props.arrow !== undefined
    );
  }

  function shouldHideStyle(type, props) {
    if (!props || typeof props !== "object") return false;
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

  function processProps(type, props) {
    try {
      if (!props || typeof props !== "object") return props;
      var cloned = null;

      // 1. Flip boolean Gift props on ChatInput / action bars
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

      // 2. Collapse matched gift buttons/icons via style (keeps original element & .type intact)
      if (shouldHideStyle(type, props)) {
        if (!cloned) cloned = Object.assign({}, props);
        if (Array.isArray(props.style)) {
          cloned.style = props.style.concat([HIDDEN_STYLE]);
        } else if (props.style) {
          cloned.style = [props.style, HIDDEN_STYLE];
        } else {
          cloned.style = HIDDEN_STYLE;
        }
        if (typeof props.onPress === "function") {
          cloned.onPress = function () {};
        }
        cloned.pointerEvents = "none";
