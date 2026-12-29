(function () {
  const { React, ReactNative } = vendetta.metro.common;
  const { findByProps, findByName, findByStoreName, findAll } = vendetta.metro;
  const { instead } = vendetta.patcher;
  const { showToast } = vendetta.ui.toasts || {};

  const patches = [];
  const giftComponents = new Set();
  const giftAssetIds = new Set();

  let stats = { icons: 0, buttons: 0, rn: 0, jsx: 0, ads: 0 };

  // Safely patch a function, React.memo, React.forwardRef, or class component
  function patchComponent(target, shouldHide, onHideReturn = null) {
    if (!target) return false;
    try {
      // React.memo wrapper
      if (target.type && typeof target.type === "object" && typeof target.type.render === "function") {
        patches.push(
          instead("render", target.type, (args, orig) =>
            shouldHide(args[0]) ? onHideReturn : orig.apply(this, args)
          )
        );
        return true;
      }
      if (typeof target.type === "function") {
        patches.push(
          instead("type", target, (args, orig) =>
            shouldHide(args[0]) ? onHideReturn : orig.apply(this, args)
          )
        );
        return true;
      }
      // React.forwardRef wrapper
      if (typeof target.render === "function") {
        patches.push(
          instead("render", target, (args, orig) =>
            shouldHide(args[0]) ? onHideReturn : orig.apply(this, args)
          )
        );
        return true;
      }
      // Class component
      if (target.prototype && typeof target.prototype.render === "function") {
        patches.push(
          instead("render", target.prototype, function (args, orig) {
            return shouldHide(this && this.props) ? onHideReturn : orig.apply(this, args);
          })
        );
        return true;
      }
    } catch {}
    return false;
  }

  function collectGiftAssets() {
    // 1. Collect numeric asset IDs from Kettu's asset registry
    try {
      const assetsApi = vendetta.ui && vendetta.ui.assets;
      if (assetsApi) {
        const all = assetsApi.all;
        if (all) {
          const entries = all instanceof Map ? Array.from(all.values()) : Object.values(all);
          for (const asset of entries) {
            if (asset && typeof asset.name === "string" && asset.name.toLowerCase().includes("gift")) {
              giftAssetIds.add(asset.id);
            }
          }
        }
        if (typeof assetsApi.getAssetIDByName === "function") {
          for (const name of [
            "GiftIcon",
            "ic_gift",
            "ic_gift_24px",
            "ic_gift_20px",
            "ic_nitro_gift",
            "NitroGiftIcon",
          ]) {
            const id = assetsApi.getAssetIDByName(name);
            if (id) giftAssetIds.add(id);
          }
        }
      }
    } catch {}

    // 2. Collect Visual Refresh icon components (Icons.GiftIcon, etc.)
    try {
      const iconModules = findAll(
        (m) => m && typeof m === "object" && (m.GiftIcon || m.NitroGiftIcon || m.GiftBoxIcon)
      );
      for (const mod of iconModules) {
        for (const key of Object.keys(mod)) {
          if (key.toLowerCase().includes("gift") && key.toLowerCase().includes("icon")) {
            const comp = mod[key];
            if (comp) {
              giftComponents.add(comp);
              // Also null out the icon export directly on the module
              try {
                if (typeof comp === "function") {
                  patches.push(instead(key, mod, () => null));
                  stats.icons++;
                } else if (patchComponent(comp, () => true)) {
                  stats.icons++;
                }
              } catch {}
            }
          }
        }
      }
    } catch {}
  }

  function isGiftProps(props) {
    if (!props || typeof props !== "object") return false;

    // Match Redesign Icon component passed as `icon` prop
    if (props.icon) {
      if (giftComponents.has(props.icon)) return true;
      if (typeof props.icon === "number" && giftAssetIds.has(props.icon)) return true;
      if (typeof props.icon === "object" && giftComponents.has(props.icon.type)) return true;
    }

    // Match legacy numeric image asset ID
    if (typeof props.source === "number" && giftAssetIds.has(props.source)) return true;
    if (props.source && typeof props.source.uri === "string" && props.source.uri.toLowerCase().includes("ic_gift")) {
      return true;
    }

    // Match accessibility labels / testIDs specific to the Gift button
    const label = String(props.accessibilityLabel || props["aria-label"] || props.label || "").toLowerCase();
    const testID = String(props.testID || "").toLowerCase();

    if (
      label === "gift" ||
      label.includes("send a gift") ||
      label.includes("gift nitro") ||
      testID.includes("gift")
    ) {
      return true;
    }

    return false;
  }

  // Detect a button container wrapping a GiftIcon or gift Image (never matches wide multi-button rows)
  function hasGiftChild(children, depth = 0) {
    if (!children || depth > 3) return false;
    if (Array.isArray(children)) {
      if (depth === 0 && children.length > 2) return false;
      for (let i = 0; i < children.length; i++) {
        if (hasGiftChild(children[i], depth + 1)) return true;
      }
      return false;
    }
    if (typeof children === "object" && children.$$typeof) {
      if (giftComponents.has(children.type)) return true;
      if (isGiftProps(children.props)) return true;
      if (children.props && children.props.children) {
        return hasGiftChild(children.props.children, depth + 1);
      }
    }
    return false;
  }

  function shouldHideButton(props) {
    if (!props || typeof props !== "object") return false;
    if (isGiftProps(props)) return true;
    if (props.onPress && hasGiftChild(props.children)) return true;
    return false;
  }

  return {
    default: {
      onLoad() {
        stats = { icons: 0, buttons: 0, rn: 0, jsx: 0, ads: 0 };
        collectGiftAssets();

        // 1. Patch Discord's Design System IconButton & PressableScale directly
        try {
          const buttonMods = findAll(
            (m) => m && typeof m === "object" && (m.IconButton || m.PressableScale)
          );
          for (const mod of buttonMods) {
            for (const key of ["IconButton", "PressableScale"]) {
              const comp = mod[key];
              if (!comp) continue;
              if (typeof comp === "function") {
                try {
                  patches.push(
                    instead(key, mod, (args, orig) =>
                      shouldHideButton(args[0]) ? null : orig.apply(this, args)
                    )
                  );
                  stats.buttons++;
                } catch {}
              } else if (patchComponent(comp, shouldHideButton)) {
                stats.buttons++;
              }
            }
          }
        } catch {}

        // 2. Patch React Native core Pressable, TouchableOpacity, and Image
        if (ReactNative) {
          if (patchComponent(ReactNative.Pressable, shouldHideButton)) stats.rn++;
          if (patchComponent(ReactNative.TouchableOpacity, shouldHideButton)) stats.rn++;
          if (patchComponent(ReactNative.TouchableWithoutFeedback, shouldHideButton)) stats.rn++;
          if (patchComponent(ReactNative.Image, isGiftProps)) stats.rn++;
        }

        // 3. Patch automatic JSX runtime (jsx / jsxs) and React.createElement
        const jsxRuntime = findByProps("jsx", "jsxs");
        if (jsxRuntime) {
          for (const fn of ["jsx", "jsxs"]) {
            if (typeof jsxRuntime[fn] === "function") {
              try {
                patches.push(
                  instead(fn, jsxRuntime, (args, orig) => {
                    const [type, props] = args;
                    if (giftComponents.has(type)) return null;
                    if (isGiftProps(props)) return null;
                    if (props && props.onPress && hasGiftChild(props.children)) return null;
                    return orig.apply(this, args);
                  })
                );
                stats.jsx++;
              } catch {}
            }
          }
        }

        if (React && typeof React.createElement === "function") {
          try {
            patches.push(
              instead("createElement", React, (args, orig) => {
                const [type, props] = args;
                if (giftComponents.has(type)) return null;
                if (isGiftProps(props)) return null;
                if (props && props.onPress && hasGiftChild(props.children)) return null;
                return orig.apply(this, args);
              })
            );
            stats.jsx++;
          } catch {}
        }

        // 4. Block Quests, Nitro Upsells, and Shop/Ad Banners
        try {
          const QuestsStore = findByStoreName && findByStoreName("QuestsStore");
          if (QuestsStore) {
            if (typeof QuestsStore.getQuest === "function") {
              patches.push(instead("getQuest", QuestsStore, () => undefined));
              stats.ads++;
            }
            if (QuestsStore.quests instanceof Map) {
              patches.push(instead("get", QuestsStore.quests, () => undefined));
              stats.ads++;
            }
          }
        } catch {}

        const UpsellActions = findByProps("openPremiumUpsellModal", "showUpsellModal");
        if (UpsellActions) {
          for (const fn of ["openPremiumUpsellModal", "showUpsellModal", "openUpsellModal"]) {
            if (typeof UpsellActions[fn] === "function") {
              patches.push(instead(fn, UpsellActions, () => {}));
              stats.ads++;
            }
          }
        }

        const adModules = [
          "QuestBanner",
          "QuestsBanner",
          "QuestPrompt",
          "ActiveQuestBanner",
          "NitroUpsell",
          "PremiumUpsell",
          "PremiumUpsellBanner",
          "ShopUpsell",
          "CollectiblesUpsell",
        ];
        for (const name of adModules) {
          const mod = findByName(name, false);
          if (mod && typeof mod.default === "function") {
            patches.push(instead("default", mod, () => null));
            stats.ads++;
          }
        }

        if (typeof showToast === "function") {
          showToast(
            `Fixcord: ${stats.icons}i/${stats.buttons}b/${stats.rn}rn/${stats.jsx}jsx/${stats.ads}ad`
          );
        }
      },

      onUnload() {
        for (const unpatch of patches) {
          try {
            unpatch();
          } catch {}
        }
        patches.length = 0;
      },
    },
  };
})();
