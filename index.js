(function () {
  const v = typeof vendetta !== "undefined" ? vendetta : window.vendetta || window.bunny;
  const patches = [];
  const giftAssetIds = new Set();
  const giftComponents = new Set();
  const seenGiftProps = new Set();
  const recentPresses = [];

  function toast(msg) {
    try {
      v?.ui?.toasts?.showToast?.(String(msg));
    } catch {}
  }

  function copyDebug(trigger, extra) {
    try {
      const payload = JSON.stringify({
        trigger,
        extra,
        giftAssets: Array.from(giftAssetIds).slice(0, 10),
        seenGiftProps: Array.from(seenGiftProps).slice(0, 20),
        recentPresses: recentPresses.slice(-5),
      });
      const cb = v?.metro?.common?.clipboard || v?.metro?.common?.ReactNative?.Clipboard;
      if (cb && typeof cb.setString === "function") {
        cb.setString(payload);
        toast("Fixcord v6: Copied gift debug to clipboard!");
      } else {
        toast("Fixcord v6 debug: " + payload.slice(0, 120));
      }
    } catch {}
  }

  function recordPress(type, props) {
    try {
      const typeName =
        typeof type === "string"
          ? type
          : type?.displayName || type?.name || type?.type?.displayName || type?.type?.name || "anon";
      recentPresses.push({
        t: typeName,
        lbl: props?.accessibilityLabel || props?.["aria-label"] || props?.label || null,
        id: props?.testID || null,
        icon: typeof props?.icon === "number" ? props.icon : props?.icon?.displayName || props?.icon?.name || null,
        src: typeof props?.source === "number" ? props.source : null,
        keys: props ? Object.keys(props).slice(0, 12) : [],
      });
      if (recentPresses.length > 10) recentPresses.shift();
    } catch {}
  }

  function isGiftText(val) {
    if (typeof val !== "string" || val.length < 4) return false;
    const s = val.toLowerCase();
    return s.includes("gift") || s.includes("present");
  }

  function inspectAndMutateProps(type, props) {
    if (!props || typeof props !== "object") return { hide: false, props };

    // 1. Direct Gift icon component or numeric asset ID
    if (giftComponents.size > 0) {
      if (giftComponents.has(type)) return { hide: true, props };
      if (props.icon && (giftComponents.has(props.icon) || giftComponents.has(props.icon.type))) {
        return { hide: true, props };
      }
    }
    if (giftAssetIds.size > 0) {
      if (typeof props.source === "number" && giftAssetIds.has(props.source)) return { hide: true, props };
      if (typeof props.icon === "number" && giftAssetIds.has(props.icon)) return { hide: true, props };
    }

    // 2. Accessibility label / testID / hint
    if (
      isGiftText(props.accessibilityLabel) ||
      isGiftText(props["aria-label"]) ||
      isGiftText(props.testID) ||
      isGiftText(props.accessibilityHint)
    ) {
      return { hide: true, props };
    }

    // 3. Dynamically disable any Gift-related props on ChatInput / native views
    let cloned = null;
    for (const k in props) {
      if (k.includes("Gift") || k.includes("gift")) {
        const typeName =
          typeof type === "string"
            ? type
            : type?.displayName || type?.name || type?.type?.displayName || "anon";
        seenGiftProps.add(`${typeName}.${k}:${typeof props[k]}`);

        const lk = k.toLowerCase();
        const val = props[k];

        if (typeof val === "boolean") {
          const targetVal = lk.includes("hide") || lk.includes("disable") ? true : false;
          if (val !== targetVal) {
            if (!cloned) cloned = Object.assign({}, props);
            cloned[k] = targetVal;
          }
        } else if (typeof val === "function" && (lk.includes("press") || lk.includes("click") || lk.includes("open"))) {
          if (!cloned) cloned = Object.assign({}, props);
          cloned[k] = function () {
            copyDebug("giftPropHandler", `${typeName}.${k}`);
          };
        }
      }
    }

    // 4. Lightweight tap recorder on interactive elements (only runs on actual tap)
    if (typeof props.onPress === "function" && !props.onPress.__fixcordWrapped) {
      const origOnPress = props.onPress;
      const wrapped = function () {
        recordPress(type, props);
        return origOnPress.apply(this, arguments);
      };
      wrapped.__fixcordWrapped = true;
      if (!cloned) cloned = Object.assign({}, props);
      cloned.onPress = wrapped;
    }

    return { hide: false, props: cloned || props };
  }

  return {
    default: {
      onLoad() {
        try {
          const { React, ReactNative, FluxDispatcher } = v.metro.common;
          const { findByProps, findByName, findByStoreName, findAll } = v.metro;
          const { instead, before } = v.patcher;

          let hookedJsx = 0;
          let hookedAds = 0;

          // Collect all gift asset IDs
          try {
            const assetsApi = v.ui?.assets;
            const all = typeof assetsApi?.all === "function" ? assetsApi.all() : assetsApi?.all;
            if (all) {
              const list = all instanceof Map ? Array.from(all.values()) : Object.values(all);
              for (const a of list) {
                if (a && typeof a.name === "string" && a.name.toLowerCase().includes("gift")) {
                  giftAssetIds.add(a.id);
                }
              }
            }
            if (typeof assetsApi?.getAssetIDByName === "function") {
              for (const n of ["GiftIcon", "ic_gift", "ic_gift_24px", "ic_gift_20px", "NitroGiftIcon"]) {
                const id = assetsApi.getAssetIDByName(n);
                if (id) giftAssetIds.add(id);
              }
            }
          } catch {}

          // Collect GiftIcon React components
          try {
            const iconMods = findAll((m) => m && typeof m === "object" && (m.GiftIcon || m.NitroGiftIcon));
            for (const mod of iconMods) {
              for (const key of Object.keys(mod)) {
                if (key.toLowerCase().includes("gift") && key.toLowerCase().includes("icon")) {
                  if (mod[key]) giftComponents.add(mod[key]);
                }
              }
            }
          } catch {}

          // Patch ALL jsx / jsxs runtime exports
          try {
            const runtimes = findAll((m) => m && typeof m.jsx === "function" && typeof m.jsxs === "function");
            for (const rt of runtimes) {
              for (const fn of ["jsx", "jsxs"]) {
                patches.push(
                  instead(fn, rt, (args, orig) => {
                    const res = inspectAndMutateProps(args[0], args[1]);
                    if (res.hide) return null;
                    if (res.props !== args[1]) args[1] = res.props;
                    return orig.apply(this, args);
                  })
                );
                hookedJsx++;
              }
            }
          } catch {}

          // Patch React.createElement
          if (React && typeof React.createElement === "function") {
            patches.push(
              instead("createElement", React, (args, orig) => {
                const res = inspectAndMutateProps(args[0], args[1]);
                if (res.hide) return null;
                if (res.props !== args[1]) args[1] = res.props;
                return orig.apply(this, args);
              })
            );
            hookedJsx++;
          }

          // Patch ActionSheet / Modal / Gift triggers to both block upsells AND snitch on Gift taps
          try {
            const ActionSheet = findByProps("openLazy", "hideActionSheet");
            if (ActionSheet && typeof ActionSheet.openLazy === "function") {
              patches.push(
                before("openLazy", ActionSheet, (args) => {
                  const key = String(args[1] || "");
                  if (key.toLowerCase().includes("gift")) {
                    copyDebug("openLazy", key);
                  }
                })
              );
            }
          } catch {}

          try {
            if (FluxDispatcher && typeof FluxDispatcher.dispatch === "function") {
              patches.push(
                before("dispatch", FluxDispatcher, (args) => {
                  const type = String(args[0]?.type || "");
                  if (type.includes("GIFT") && (type.includes("OPEN") || type.includes("MODAL") || type.includes("SHEET"))) {
                    copyDebug("dispatch", type);
                  }
                })
              );
            }
          } catch {}

          // Hide Quests & Nitro Upsells
          try {
            const QuestsStore = findByStoreName?.("QuestsStore");
            if (QuestsStore && typeof QuestsStore.getQuest === "function") {
              patches.push(instead("getQuest", QuestsStore, () => undefined));
              hookedAds++;
            }
          } catch {}

          try {
            const UpsellActions = findByProps("openPremiumUpsellModal", "showUpsellModal");
            if (UpsellActions) {
              for (const fn of ["openPremiumUpsellModal", "showUpsellModal", "openUpsellModal"]) {
                if (typeof UpsellActions[fn] === "function") {
                  patches.push(instead(fn, UpsellActions, () => {}));
                  hookedAds++;
                }
              }
            }
          } catch {}

          for (const name of [
            "QuestBanner",
            "QuestsBanner",
            "QuestPrompt",
            "ActiveQuestBanner",
            "NitroUpsell",
            "PremiumUpsell",
            "PremiumUpsellBanner",
            "ShopUpsell",
            "CollectiblesUpsell",
          ]) {
            const mod = findByName(name, false);
            if (mod && typeof mod.default === "function") {
              patches.push(instead("default", mod, () => null));
              hookedAds++;
            }
          }

          toast(`Fixcord v6 loaded (${giftAssetIds.size}a/${giftComponents.size}c/${hookedJsx}j/${hookedAds}ad)`);
        } catch (err) {
          toast("Fixcord v6 ERROR: " + (err?.message || err));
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
