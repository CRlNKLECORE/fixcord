(function () {
  const { findByName, findByProps } = vendetta.metro;
  const { after, instead } = vendetta.patcher;
  const { findInReactTree } = vendetta.utils;

  const patches = [];

  function isGiftElement(node) {
    if (!node || !node.props) return false;
    const label = String(node.props.accessibilityLabel || node.props.label || "").toLowerCase();
    const testID = String(node.props.testID || "").toLowerCase();
    const source = String(node.props.source || "");
    return label.includes("gift") || testID.includes("gift") || source.includes("ic_gift");
  }

  function stripGiftButtons(tree) {
    if (!tree) return tree;
    if (Array.isArray(tree)) {
      return tree.filter((child) => !isGiftElement(child)).map(stripGiftButtons);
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
        const ChatInput = findByName("ChatInput", false) || findByName("ChatInputNew", false);
        if (ChatInput && ChatInput.default) {
          patches.push(
            after("default", ChatInput, (_, res) => {
              try {
                const inputNode = findInReactTree(res, (n) => n && n.props && n.props.canSendGift !== undefined);
                if (inputNode && inputNode.props) inputNode.props.canSendGift = false;
                return stripGiftButtons(res);
              } catch {
                return res;
              }
            })
          );
        }

        const ChatInputActions = findByName("ChatInputActions", false);
        if (ChatInputActions && ChatInputActions.default) {
          patches.push(
            after("default", ChatInputActions, (_, res) => {
              try {
                return stripGiftButtons(res);
              } catch {
                return res;
              }
            })
          );
        }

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
          const mod = findByName(name, false);
          if (mod && mod.default) {
            patches.push(instead("default", mod, () => null));
          }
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
