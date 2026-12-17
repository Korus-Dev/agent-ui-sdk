import type { BrowserTranslator } from '../../browser/ui-contracts';
const messages: Record<string, string> = {
    "annotate": "Annotate",
    "annotationComment": "Markdown annotation comment",
    "commentPlaceholder": "What should change?",
    "saveAnnotation": "Add annotation",
    "editAnnotation": "Edit annotation {number}",
    "saveChanges": "Save changes",
    "outline": "Outline",
    "documentOutline": "Document outline",
    "headingLevel": "{title} (heading level {level})",
    "loadingMarkdown": "Loading markdown...",
    "noMarkdownContent": "No markdown content.",
    "unableToLoadMarkdown": "Unable to load markdown."
  };
export const markdownTranslation: BrowserTranslator = (key, parameters = {}) => {
 const text = key === 'visualize.kind.mermaid' ? 'Mermaid diagram' : messages[key.replace('surface.markdownPanel.', '')] ?? key;
 return text.replace(/\{([^}]+)\}/g, (match, name: string) => String(parameters[name] ?? match));
};
