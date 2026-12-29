import { findByName, findByProps } from "@vendetta/metro";
import { after, instead } from "@vendetta/patcher";
import { findInReactTree } from "@vendetta/utils";

const patches: (() => void)[] = [];

// Helper to check if a React element is the Gift button
function isGiftElement(node: any): boolean {
  if (!node?.props) return false;
  const label = String(node.props.accessibilityLabel ?? node.props.label ?? "").toLowerCase();
  const testID = String(node.props.testID ?? "").toLowerCase();
  const source = String(node.props.source ?? "");

  return (
    label.includes("gift") ||
    testID.includes("gift") ||
    source.includes("ic_gift")
  );
}

// Recursively prune gift buttons from a React tree
function stripGiftButtons(tree: any): any {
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

export default {
  onLoad() {
    // 1. Remove Gift Button from Chat Input Bar
    const ChatInput =
      findByName("ChatInput", false) ??
      findByName("ChatInputNew", false);

    if (ChatInput?.default) {
      patches.push(
        after("default", ChatInput, (_, res) => {
          try {
            // Also disable the prop flag if present on newer builds
            const inputNode = findInReactTree(res, (n) => n?.props?.canSendGift !== undefined);
            if (inputNode?.props) {
              inputNode.props.canSendGift = false;
            }
            return stripGiftButtons(res);
          } catch {
            return res;
          }
        })
      );
    }

    // Fallback: patch ChatInputActions directly if exposed separately
    const ChatInputActions = findByName("ChatInputActions", false);
    if (ChatInputActions?.default) {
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

    // 2. Hide Quests, Nitro Upsells, and Shop/Ad Banners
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
      if (mod?.default) {
        patches.push(instead("default", mod, () => null));
      }
    }

    // 3. Block Nitro/Quest Upsell Modals from opening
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
};
