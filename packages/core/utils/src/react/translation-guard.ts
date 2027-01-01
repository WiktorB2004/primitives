import * as React from 'react';

interface TranslationGuardProps {
  getContainer: () => Node | null | undefined;
  getText: () => React.ReactNode;
  children?: React.ReactNode;
}

interface DisplacedText {
  node: Text;
  data: string;
  replacement: ChildNode;
  // Set if the translator moved the text instead of removing it
  parent: Node | null;
  nextSibling: Node | null;
}

// Browsers replace text nodes when they translate a page, which makes React throw when it removes
// the text. This puts the original text back while React updates the DOM.
// See https://github.com/radix-ui/primitives/issues/2578
export class TranslationGuard extends React.Component<TranslationGuardProps> {
  container: Node | null = null;
  nodes: ChildNode[] = [];
  ownTexts = new Set<ChildNode>();
  displacedTexts: DisplacedText[] = [];

  componentDidMount() {
    this.recordNodes();
  }

  getSnapshotBeforeUpdate() {
    this.restoreTexts();
    return null;
  }

  componentDidUpdate() {
    this.recordNodes();
    for (const { node, data, replacement, parent, nextSibling } of this.displacedTexts) {
      if (node.parentNode === this.container && node.data === data) {
        node.replaceWith(replacement);
        parent?.insertBefore(node, nextSibling);
      }
    }
    this.displacedTexts = [];
  }

  componentWillUnmount() {
    this.restoreTexts();
  }

  recordNodes() {
    this.container = this.props.getContainer() ?? null;
    this.nodes = this.container ? Array.from(this.container.childNodes) : [];
    const texts = React.Children.toArray(this.props.getText())
      .filter((child) => typeof child === 'string' || typeof child === 'number')
      .map(String);
    this.ownTexts = new Set(
      this.nodes.filter((node) => node.nodeType === 3 && texts.includes((node as Text).data)),
    );
  }

  restoreTexts() {
    const { container, nodes } = this;
    if (!container) {
      return;
    }
    let previous: ChildNode | null = null;
    for (const node of nodes) {
      if (node.parentNode !== container) {
        const replacement: ChildNode | null = previous
          ? previous.nextSibling
          : container.firstChild;
        // React may have removed text of a nested component itself, so only a `font` element
        // proves that it was translated
        const isReplaced =
          node.nodeType === 3 &&
          replacement !== null &&
          !nodes.includes(replacement) &&
          (this.ownTexts.has(node) || replacement.nodeName === 'FONT');
        if (!isReplaced) {
          // Don't mistake its translation for that of the next text
          if (node.nodeType === 3 && replacement && !nodes.includes(replacement)) {
            previous = replacement;
          }
          continue;
        }
        const text = node as Text;
        const { parentNode: parent, nextSibling } = text;
        container.replaceChild(text, replacement);
        this.displacedTexts.push({ node: text, data: text.data, replacement, parent, nextSibling });
      }
      previous = node;
    }
  }

  render() {
    return this.props.children;
  }
}
