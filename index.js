(function () {
  const { findByName, findByProps, findAll } = vendetta.metro;
  const { before, after, instead } = vendetta.patcher;

  const patches = [];

  function patchComponent(mod, handler, type = "instead") {
    if (!mod) return;
    const patchFn = type === "before" ? before : type === "after" ? after : instead;

    if (typeof mod.default === "function") {
      patches.push(patchFn("default", mod, handler));
    } else if (mod.default && typeof mod.default.type === "function") {
      // React.memo wrapper
      patches.push(patchFn("type", mod.default, handler));
    } else if (mod.default && typeof mod.default.render === "function") {
      // React.forwardRef wrapper
      patches.push(patchFn("render", mod.default, handler));
    }
  }

  function isGiftElement(node) {
    if (!node || !node.props) return false;
    const label = String(node.props.accessibilityLabel || node.props.label || "").toLowerCase();
    const testID = String(node.props.testID || "").toLowerCase();
    const name = String(node.type?.displayName || node.type?.name || "").toLowerCase();
    return label.includes("gift") || testID.includes("gift") || name.includes("gift");
  }

  function stripGiftButtons(tree) {
    if (!tree) return tree;
    if (Array.isArray(tree)) {
      return tree.filter((c) => !isGiftElement(c)).map(stripGiftButtons);
    }
    if (typeof tree === "object" && tree.props) {
      if (isGiftElement(tree)) return null;
      if (tree.props.children) {
        tree.props.children = stripGiftButtons(tree.props.children);
      }
    }
    return tree;
  }

  return {
    default: {
      onLoad() {
        // 1. Directly kill dedicated Gift button components
        const giftModules = [
          "GiftButton",
          "ChatInputGiftButton",
          "GiftActionButton",
          "NitroGiftButton",
          "ChatInputGift",
        ];
        for (const name of giftModules) {
          patchComponent(findByName(name, false), () => null, "instead");
        }

        // 2. Force gift props off on ChatInput / native chat bar wrappers
        const chatInputNames = [
          "ChatInput",
          "ChatInputNew",
          "ChatInputBar",
          "ChatInputWrapper",
          "ChatInputActions",
          "DCDChatInput",
        ];
        for (const name of chatInputNames) {
          const mod = findByName(name, false);
          patchComponent(
            mod,
            (args) => {
              if (args[0] && typeof args[0] === "object") {
                args[0].canSendGift = false;
                args[0].showGiftButton = false;
                args[0].isGiftButtonEnabled = false;
                args[0].hideGiftButton = true;
                args[0].isGiftButtonHidden = true;
              }
            },
            "before"
          );
          patchComponent(
            mod,
            (_, res) => {
              try {
                return stripGiftButtons(res);
              } catch {
                return res;
              }
            },
            "after"
          );
        }

        // 3. Catch native Gift button visibility helpers if exposed
        const giftHelpers = findAll(
          (m) => m && (typeof m.canSendGift === "function" || typeof m.shouldShowGiftButton === "function")
        );
        for (const helper of giftHelpers) {
          if (typeof helper.canSendGift === "function") {
            patches.push(instead("canSendGift", helper, () => false));
          }
          if (typeof helper.shouldShowGiftButton === "function") {
            patches.push(instead("shouldShowGiftButton", helper, () => false));
          }
        }

        // 4. Hide Quests, Nitro Upsells, and Shop/Ad Banners
        const adModuleNames = [
          "QuestBanner",
          "QuestsBanner",
          "QuestPrompt",
          "NitroUpsell",
          "PremiumUpsell",
          "PremiumUpsellBanner",
          "ShopUpsell",
          "CollectiblesUpsell",
        ];
        for (const name of adModuleNames) {
          patchComponent(findByName(name, false), () => null, "instead");
        }

        const UpsellActions = findByProps("openPremiumUpsellModal", "showUpsellModal");
        if (UpsellActions) {
          if (UpsellActions.openPremiumUpsellModal) {
            patches.push(instead("openPremiumUpsellModal", UpsellActions, () => {}));
          }
          if (UpsellActions.showUpsellModal) {
            patches.push(instead("showUpsellModal", UpsellActions, () => {}));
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
