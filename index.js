(function () {
  const { React } = vendetta.metro.common;
  const { findByProps, findByName } = vendetta.metro;
  const { instead } = vendetta.patcher;
  const { getAssetIDByName } = vendetta.ui.assets;

  const patches = [];

  // Resolve Discord's actual numeric asset IDs for the gift icon
  const giftAssetNames = [
    "GiftIcon",
    "ic_gift",
    "ic_gift_24px",
    "ic_gift_20px",
    "ic_nitro_gift",
    "NitroGiftIcon",
  ];
  const giftAssetIds = new Set(
    giftAssetNames.map((n) => getAssetIDByName(n)).filter(Boolean)
  );

  function hasGiftIcon(props) {
    if (!props) return false;
    // Check numeric asset ID on Image / Icon / IconButton
    if (props.source && giftAssetIds.has(props.source)) return true;
    if (props.icon && giftAssetIds.has(props.icon)) return true;

    // Check accessibility labels / testIDs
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
        // 1. Intercept React.createElement to drop gift buttons by asset ID or label
        if (React && React.createElement) {
          patches.push(
            instead("createElement", React, (args, orig) => {
              const [, props] = args;
              if (props && hasGiftIcon(props)) {
                return null;
              }
              return orig.apply(this, args);
            })
          );
        }

        // 2. Block Nitro / Quest / Shop upsell modals & banners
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
