import * as React from 'react';

interface TranslationAnchorsProps {
  getContainer: () => Element | null | undefined;
  /** Also covers text in descendants of the container. */
  deep?: boolean;
  children?: React.ReactNode;
}

interface DisplacedText {
  text: ChildNode;
  // Set if the translator moved the text instead of removing it
  parent: Node | null;
  nextSibling: Node | null;
}

// Browsers replace text nodes when they translate a page, which makes React throw when it inserts
// an element before the text. This puts the original text back while React updates the DOM.
// See https://github.com/radix-ui/primitives/issues/2578
class TranslationAnchorsImpl extends React.Component<TranslationAnchorsProps> {
  records: { container: Node; nodes: ChildNode[] }[] = [];
  displacedTexts: DisplacedText[] = [];

  getSnapshotBeforeUpdate() {
    for (const { container, nodes } of this.records) {
      let previous: ChildNode | null = null;
      for (const node of nodes) {
        if (node.parentNode !== container) {
          if (node.nodeType !== 3) {
            continue;
          }
          const { parentNode: parent, nextSibling } = node;
          container.insertBefore(node, previous ? previous.nextSibling : container.firstChild);
          this.displacedTexts.push({ text: node, parent, nextSibling });
        }
        previous = node;
      }
    }
    return null;
  }

  componentDidUpdate() {
    this.record();
    for (const { text, parent, nextSibling } of this.displacedTexts.reverse()) {
      if (parent) {
        parent.insertBefore(text, nextSibling);
      } else {
        text.remove();
      }
    }
    this.displacedTexts = [];
  }

  record() {
    const container = this.props.getContainer();
    const containers = new Set<Node>(container ? [container] : []);
    if (container && this.props.deep) {
      const walker = container.ownerDocument.createTreeWalker(container, 4);
      while (walker.nextNode()) {
        containers.add(walker.currentNode.parentNode!);
      }
    }
    this.records = Array.from(containers, (container) => {
      const nodes = Array.from(container.childNodes);
      // Keep missing texts, another instance with the same container may have removed them again
      const previousNodes = this.records.find((record) => record.container === container)?.nodes;
      previousNodes?.forEach((node, index) => {
        if (node.nodeType === 3 && !nodes.includes(node)) {
          nodes.splice(nodes.indexOf(previousNodes[index - 1]!) + 1, 0, node);
        }
      });
      return { container, nodes };
    });
  }

  render() {
    return this.props.children;
  }
}

export function TranslationAnchors(props: TranslationAnchorsProps) {
  const ref = React.useRef<TranslationAnchorsImpl>(null);
  // The ref of a parent container isn't set yet in `componentDidMount`
  React.useEffect(() => ref.current?.record(), []);
  return React.createElement(TranslationAnchorsImpl, { ...props, ref });
}
