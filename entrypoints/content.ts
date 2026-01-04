import { defineContentScript } from 'wxt/sandbox';
import { findElement, getSelectorsForDomain } from '../utils/selectors';
import { wrapGenerationPrompt, createReviewPrompt } from '../utils/prompts';

interface ContentMessage {
  type: 'GENERATE' | 'REVIEW' | 'SYNTHESIS' | 'RETRY' | 'PING';
  query?: string;
  responses?: string;
  content?: string;
  tabId?: number;
}

export default defineContentScript({
  matches: ['https://chatgpt.com/*', 'https://perplexity.ai/*', 'https://gemini.google.com/*'],
  runAt: 'document_idle',
  main(ctx) {
    let isProcessing = false;
    let currentTimeout: number | null = null;
    let isCouncilMember = false;

    function getCurrentDomain(): string {
      return window.location.hostname;
    }

    async function injectQuery(text: string): Promise<boolean> {
      const domain = getCurrentDomain();
      const selectors = getSelectorsForDomain(domain);

      if (!selectors) {
        return false;
      }

      const input = findElement(selectors.input);
      if (!input) {
        return false;
      }

      input.focus();
      await new Promise((resolve) => setTimeout(resolve, 100));

      if (input.tagName === 'TEXTAREA' || input.contentEditable === 'true') {
        try {
          document.execCommand('selectAll', false, null);
          document.execCommand('insertText', false, text);
        } catch (e) {
          if (input.tagName === 'TEXTAREA') {
            const textarea = input as HTMLTextAreaElement;
            textarea.value = text;
            textarea.dispatchEvent(new Event('input', { bubbles: true }));
            textarea.dispatchEvent(new Event('change', { bubbles: true }));
          } else if (input.contentEditable === 'true') {
            input.textContent = text;
            input.dispatchEvent(new Event('input', { bubbles: true }));
          }
        }
      }

      return true;
    }

    function clickSend(): boolean {
      const domain = getCurrentDomain();
      const selectors = getSelectorsForDomain(domain);

      if (!selectors) {
        return false;
      }

      const sendButton = findElement(selectors.sendButton);
      if (!sendButton) {
        return false;
      }

      sendButton.click();
      return true;
    }

    function waitForResponse(): Promise<string> {
      return new Promise((resolve, reject) => {
        const domain = getCurrentDomain();
        const selectors = getSelectorsForDomain(domain);

        if (!selectors) {
          reject(new Error('Selectors not found for domain'));
          return;
        }

        const container = findElement(selectors.responseContainer);
        if (!container) {
          reject(new Error('Response container not found'));
          return;
        }

        const maxWaitTime = 60000;
        const startTime = Date.now();
        const stabilityDelay = 3000;
        let lastChange = Date.now();
        let lastContent = container.innerText || container.textContent || '';

        const observer = new MutationObserver(() => {
          const currentContent = container.innerText || container.textContent || '';
          if (currentContent !== lastContent) {
            lastChange = Date.now();
            lastContent = currentContent;
          }
        });

        observer.observe(container, {
          childList: true,
          subtree: true,
          characterData: true,
        });

        const checkStable = setInterval(() => {
          const stopButton = selectors.stopButton
            ? findElement(selectors.stopButton)
            : null;

          const timeSinceLastChange = Date.now() - lastChange;
          const isStable = timeSinceLastChange >= stabilityDelay;
          const isNotStreaming = !stopButton || stopButton.offsetParent === null;

          if (isStable && isNotStreaming) {
            const response = scrapeResponse();
            if (response && response.length > 50) {
              clearInterval(checkStable);
              observer.disconnect();
              resolve(response);
              return;
            }
          }

          if (Date.now() - startTime > maxWaitTime) {
            clearInterval(checkStable);
            observer.disconnect();
            reject(new Error('Response timeout'));
            return;
          }
        }, 1000);
      });
    }

    function scrapeResponse(): string {
      const domain = getCurrentDomain();
      const selectors = getSelectorsForDomain(domain);

      if (!selectors) {
        return '';
      }

      const container = findElement(selectors.responseContainer);
      if (!container) {
        return '';
      }

      return container.innerText || container.textContent || '';
    }

    async function handleGenerate(message: ContentMessage): Promise<string> {
      if (isProcessing) {
        throw new Error('Already processing a request');
      }

      isProcessing = true;

      try {
        const query = message.query || '';
        const wrappedQuery = wrapGenerationPrompt(query, 200);

        if (!injectQuery(wrappedQuery)) {
          throw new Error('Failed to inject query into input field');
        }

        await new Promise((resolve) => setTimeout(resolve, 500));

        if (!clickSend()) {
          throw new Error('Failed to click send button');
        }

        const response = await waitForResponse();
        return response;
      } finally {
        isProcessing = false;
      }
    }

    async function handleReview(message: ContentMessage): Promise<string> {
      if (isProcessing) {
        throw new Error('Already processing a request');
      }

      isProcessing = true;

      try {
        const responses = message.responses || '';
        const reviewPrompt = `Please review and critique the following responses. Consider accuracy, clarity, completeness, and any potential issues. Provide a structured review ranking which response is better and why.\n\n${responses}`;

        if (!(await injectQuery(reviewPrompt))) {
          throw new Error('Failed to inject review prompt');
        }

        await new Promise((resolve) => setTimeout(resolve, 500));

        if (!clickSend()) {
          throw new Error('Failed to click send button');
        }

        const response = await waitForResponse();
        return response;
      } finally {
        isProcessing = false;
      }
    }

    async function handleSynthesis(message: ContentMessage): Promise<string> {
      if (isProcessing) {
        throw new Error('Already processing a request');
      }

      isProcessing = true;

      try {
        const content = message.content || '';

        if (!(await injectQuery(content))) {
          throw new Error('Failed to inject synthesis prompt');
        }

        await new Promise((resolve) => setTimeout(resolve, 500));

        if (!clickSend()) {
          throw new Error('Failed to click send button');
        }

        const response = await waitForResponse();
        return response;
      } finally {
        isProcessing = false;
      }
    }

    function handleRetry() {
      if (currentTimeout) {
        clearTimeout(currentTimeout);
        currentTimeout = null;
      }
      isProcessing = false;
    }

    chrome.runtime.onMessage.addListener(
      (message: ContentMessage, sender, sendResponse) => {
        console.log('CTO LOG: Content script received message', message.type, 'on', window.location.hostname);

        if (message.type === 'PING') {
          const isActive = document.visibilityState === 'visible' || isCouncilMember;
          if (isActive) {
            isCouncilMember = true;
            sendResponse({ status: 'READY' });
          } else {
            sendResponse({ status: 'NOT_READY' });
          }
          return true;
        }

        if (message.type === 'RETRY') {
          handleRetry();
          sendResponse({ success: true });
          return true;
        }

        let promise: Promise<string>;

        switch (message.type) {
          case 'GENERATE':
            promise = handleGenerate(message);
            break;
          case 'REVIEW':
            promise = handleReview(message);
            break;
          case 'SYNTHESIS':
            promise = handleSynthesis(message);
            break;
          default:
            sendResponse({ error: 'Unknown message type' });
            return true;
        }

        promise
          .then((content) => {
            sendResponse({ content });
          })
          .catch((error) => {
            sendResponse({
              error: error instanceof Error ? error.message : 'Unknown error',
            });
          });

        return true;
      }
    );
  },
});
