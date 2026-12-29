(function () {
  const { React } = vendetta.metro.common;
  const { findByProps, findByName } = vendetta.metro;
  const { instead } = vendetta.patcher;

  const patches = [];
  const giftAssetIds = new Set();

  // Dynamically collect EVERY numeric asset ID with "gift" in its name
  try {
    const allAssets = vendetta.ui?.assets?.all;
    if (allAssets) {
      for (const asset of Object.values(allAssets)) {
        if (asset && typeof asset.name === "string" && asset.name.toLowerCase().includes("gift")) {
          giftAssetIds.add(asset.id);
        }
      }
    }
  } catch {}

  function isGiftNode(props) {
    if (!props || typeof props !== "object") return false;

    // 1. Match numeric asset IDs on Icon / Image / IconButton
    if (typeof props.source === "number" && giftAssetIds.has(props.source)) return true;
    if (typeof props.icon === "number" && giftAssetIds.has(props.icon)) return true;

    // 2. Match accessibility labels / testIDs on the button wrapper itself
    const label = String(props.accessibilityLabel || props.label || "").toLowerCase();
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

  return {
    default: {
      onLoad() {
        // Patch React's automatic JSX runtime (what modern Discord mobile actually uses)
        const jsxRuntime = findByProps("jsx", "jsxs");
        if (jsxRuntime) {
          if (typeof jsxRuntime.jsx === "function") {
            patches.push(
              instead("jsx", jsxRuntime, (args, orig) => {
                if (isGiftNode(args[1])) return null;
                return orig.apply(this, args);
              })
            );
          }
          if (typeof jsxRuntime.jsxs === "function") {
            patches.push(
              instead("jsxs", jsxRuntime, (args, orig) => {
                if (isGiftNode(args[1])) return null;
                return orig.apply(this, args);
              })
            );
          }
        }

        // Fallback for any legacy components still using React.createElement
        if (React && typeof React.createElement === "function") {
          patches.push(
            instead("createElement", React, (args, orig) => {
              if (isGiftNode(args[1])) return null;
              return orig.apply(this, args);
            })
          );
        }

        // Block Nitro / Quest / Shop upsell modals & banners
        const UpsellActions = findByProps("openPremiumUpsellModal", "showUpsellModal");
        if (UpsellActions) {
          if (UpsellActions.openPremiumUpsellModal) {
            patches.push(instead("openPremiumUpsellModal", UpsellActions, () => {}));
          }
          if (UpsellActions.showUpsellModal) {
            patches.push(instead("showUpsellModal", UpsellActions, () => {}));
          }
        }

        const adModules = [
          "QuestBanner",
          "QuestsBanner",
          "QuestPrompt",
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
          }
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
