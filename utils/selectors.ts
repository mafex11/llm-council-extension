export interface SiteSelectors {
  input: string[];
  sendButton: string[];
  responseContainer: string[];
  completionIndicator: string[];
  stopButton?: string[];
}

export const SELECTORS: Record<string, SiteSelectors> = {
  'chatgpt.com': {
    input: [
      'textarea[data-id="root"]',
      'textarea[placeholder*="Message"]',
      'textarea#prompt-textarea',
      '[contenteditable="true"][role="textbox"]',
      'textarea',
    ],
    sendButton: [
      'button[data-testid*="send"]',
      'button[aria-label*="Send"]',
      'button:has(svg[data-icon="paper-plane"])',
      'button[type="submit"]',
    ],
    responseContainer: [
      '[data-message-author-role="assistant"]',
      '.markdown',
      '[class*="response"]',
      '[class*="message"]',
    ],
    completionIndicator: [
      'button[aria-label*="Stop"]',
      'button[data-testid*="stop"]',
      '[class*="stop"]',
    ],
    stopButton: [
      'button[aria-label*="Stop"]',
      'button[data-testid*="stop"]',
    ],
  },
  'perplexity.ai': {
    input: [
      'textarea[placeholder*="Ask"]',
      'div[contenteditable="true"]',
      'textarea',
    ],
    sendButton: [
      'button[aria-label*="Submit"]',
      'button:has(svg[data-icon="arrow-right"])',
      'button[type="submit"]',
    ],
    responseContainer: [
      '[class*="prose"]',
      '.mt-4.contents',
      '[class*="answer"]',
      '[class*="response"]',
      '[class*="content"]',
    ],
    completionIndicator: [
      'button[aria-label*="Stop"]',
      'button:has(svg[data-icon="stop"])',
      '[class*="stop"]',
    ],
    stopButton: [
      'button[aria-label*="Stop"]',
      'button:has(svg[data-icon="stop"])',
    ],
  },
  'gemini.google.com': {
    input: [
      'textarea[placeholder*="Enter"]',
      'textarea[aria-label*="prompt"]',
      '[contenteditable="true"]',
      'textarea',
    ],
    sendButton: [
      'button[aria-label*="Send"]',
      'button[type="submit"]',
      'button:has(svg)',
    ],
    responseContainer: [
      '[class*="response"]',
      '[class*="answer"]',
      '[class*="content"]',
    ],
    completionIndicator: [
      'button[aria-label*="Stop"]',
      '[class*="stop"]',
    ],
    stopButton: [
      'button[aria-label*="Stop"]',
    ],
  },
};

export function findElement(selectors: string[]): HTMLElement | null {
  for (const selector of selectors) {
    try {
      const element = document.querySelector<HTMLElement>(selector);
      if (element) return element;
    } catch (e) {
      continue;
    }
  }
  return null;
}

export function getSelectorsForDomain(domain: string): SiteSelectors | null {
  for (const [key, selectors] of Object.entries(SELECTORS)) {
    if (domain.includes(key)) {
      return selectors;
    }
  }
  return null;
}

