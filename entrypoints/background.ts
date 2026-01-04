import { defineBackground } from 'wxt/sandbox';
import { anonymizeForReview } from '../utils/anonymizer';
import { createSynthesisPrompt } from '../utils/prompts';

type PipelineState = 'idle' | 'generation' | 'review' | 'synthesis' | 'complete';

interface CurrentSession {
  chatgpt1?: number;
  chatgpt2?: number;
  perplexity?: number;
  gemini?: number;
  state: PipelineState;
  query?: string;
  responses?: {
    chatgpt?: string;
    perplexity?: string;
    gemini?: string;
  };
  reviews?: {
    chatgpt?: string;
    perplexity?: string;
    gemini?: string;
  };
  finalAnswer?: string;
}

interface StartCouncilMessage {
  type: 'START_COUNCIL';
  query: string;
}

interface RequestCurrentStateMessage {
  type: 'REQUEST_CURRENT_STATE';
}

interface BackgroundMessage {
  type: 'STATE_UPDATE' | 'ERROR';
  state?: PipelineState;
  responses?: { chatgpt?: string; perplexity?: string; gemini?: string };
  reviews?: { chatgpt?: string; perplexity?: string; gemini?: string };
  finalAnswer?: string;
  message?: string;
}

export default defineBackground(() => {
  const TIMEOUT_MS = 45000;
  let currentSession: CurrentSession = { state: 'idle' };
  let heartbeatInterval: ReturnType<typeof setInterval> | null = null;

  function startHeartbeat() {
    if (heartbeatInterval) {
      clearInterval(heartbeatInterval);
    }

    heartbeatInterval = setInterval(() => {
      if (currentSession.state !== 'idle') {
        chrome.runtime.getPlatformInfo(() => {});
      } else {
        if (heartbeatInterval) {
          clearInterval(heartbeatInterval);
          heartbeatInterval = null;
        }
      }
    }, 20000);
  }

  async function pingTab(tabId: number): Promise<boolean> {
    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        resolve(false);
      }, 2000);

      chrome.tabs.sendMessage(
        tabId,
        { type: 'PING' },
        (response) => {
          clearTimeout(timeout);
          if (chrome.runtime.lastError) {
            resolve(false);
            return;
          }
          resolve(response?.status === 'READY');
        }
      );
    });
  }

  async function waitForTabReady(tabId: number, maxWait: number = 30000): Promise<boolean> {
    const startTime = Date.now();
    const pollInterval = 500;

    while (Date.now() - startTime < maxWait) {
      const tab = await chrome.tabs.get(tabId);
      
      if (tab.status === 'complete') {
        const isReady = await pingTab(tabId);
        if (isReady) {
          return true;
        }
      }

      await new Promise((resolve) => setTimeout(resolve, pollInterval));
    }

    return false;
  }

  async function checkLoginStatus(tabId: number, modelName: string): Promise<boolean> {
    try {
      const tab = await chrome.tabs.get(tabId);
      const url = tab.url || '';

      if (modelName === 'ChatGPT') {
        return !url.includes('/auth/login') && !url.includes('/login');
      } else if (modelName === 'Perplexity') {
        return !url.includes('/login') && !url.includes('/signin');
      } else if (modelName === 'Gemini') {
        return !url.includes('/signin') && !url.includes('/login');
      }

      return true;
    } catch {
      return false;
    }
  }

  async function openAndWaitForTab(
    url: string,
    modelName: string
  ): Promise<{ tabId: number; needsLogin: boolean }> {
    const tab = await chrome.tabs.create({ url, active: false });
    
    if (!tab.id) {
      throw new Error(`Failed to open ${modelName} tab`);
    }

    const isReady = await waitForTabReady(tab.id, 30000);
    
    if (!isReady) {
      const needsLogin = !(await checkLoginStatus(tab.id, modelName));
      return { tabId: tab.id, needsLogin };
    }

    const needsLogin = !(await checkLoginStatus(tab.id, modelName));
    return { tabId: tab.id, needsLogin };
  }

  async function findTabsForCouncil(): Promise<CurrentSession | { error: string }> {
    const allTabs = await chrome.tabs.query({});

    const chatgptTabs = allTabs.filter((tab) => tab.url?.includes('chatgpt.com'));
    const perplexityTabs = allTabs.filter((tab) => tab.url?.includes('perplexity.ai'));
    const geminiTabs = allTabs.filter((tab) => tab.url?.includes('gemini.google.com'));

    const readyChatgptTabs: number[] = [];
    const readyPerplexityTabs: number[] = [];
    const readyGeminiTabs: number[] = [];
    const loginErrors: string[] = [];

    for (const tab of chatgptTabs) {
      if (tab.id) {
        const isReady = await pingTab(tab.id);
        if (isReady) {
          const needsLogin = !(await checkLoginStatus(tab.id, 'ChatGPT'));
          if (needsLogin) {
            loginErrors.push('ChatGPT');
          } else {
            readyChatgptTabs.push(tab.id);
          }
        }
      }
    }

    for (const tab of perplexityTabs) {
      if (tab.id) {
        const isReady = await pingTab(tab.id);
        if (isReady) {
          const needsLogin = !(await checkLoginStatus(tab.id, 'Perplexity'));
          if (needsLogin) {
            loginErrors.push('Perplexity');
          } else {
            readyPerplexityTabs.push(tab.id);
          }
        }
      }
    }

    for (const tab of geminiTabs) {
      if (tab.id) {
        const isReady = await pingTab(tab.id);
        if (isReady) {
          const needsLogin = !(await checkLoginStatus(tab.id, 'Gemini'));
          if (needsLogin) {
            loginErrors.push('Gemini');
          } else {
            readyGeminiTabs.push(tab.id);
          }
        }
      }
    }

    while (readyChatgptTabs.length < 2) {
      try {
        const { tabId, needsLogin } = await openAndWaitForTab('https://chatgpt.com', 'ChatGPT');
        if (needsLogin) {
          loginErrors.push('ChatGPT');
          break;
        }
        readyChatgptTabs.push(tabId);
      } catch (error) {
        return {
          error: `Failed to open ChatGPT tab: ${error instanceof Error ? error.message : 'Unknown error'}`,
        };
      }
    }

    while (readyPerplexityTabs.length < 1) {
      try {
        const { tabId, needsLogin } = await openAndWaitForTab('https://perplexity.ai', 'Perplexity');
        if (needsLogin) {
          loginErrors.push('Perplexity');
          break;
        }
        readyPerplexityTabs.push(tabId);
      } catch (error) {
        return {
          error: `Failed to open Perplexity tab: ${error instanceof Error ? error.message : 'Unknown error'}`,
        };
      }
    }

    while (readyGeminiTabs.length < 1) {
      try {
        const { tabId, needsLogin } = await openAndWaitForTab('https://gemini.google.com', 'Gemini');
        if (needsLogin) {
          loginErrors.push('Gemini');
          break;
        }
        readyGeminiTabs.push(tabId);
      } catch (error) {
        return {
          error: `Failed to open Gemini tab: ${error instanceof Error ? error.message : 'Unknown error'}`,
        };
      }
    }

    if (loginErrors.length > 0) {
      return {
        error: `Please log in to: ${loginErrors.join(', ')}. The tabs have been opened for you.`,
      };
    }

    if (readyChatgptTabs.length < 2 || readyPerplexityTabs.length < 1 || readyGeminiTabs.length < 1) {
      return {
        error: 'Could not prepare all required tabs. Please ensure you are logged in to all services.',
      };
    }

    return {
      chatgpt1: readyChatgptTabs[0],
      chatgpt2: readyChatgptTabs[1],
      perplexity: readyPerplexityTabs[0],
      gemini: readyGeminiTabs[0],
      state: 'idle',
    };
  }

  async function sendToTabWithTimeout(
    tabId: number,
    message: any,
    timeout: number = TIMEOUT_MS
  ): Promise<string> {
    return new Promise((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        reject(new Error('Timeout'));
      }, timeout);

      chrome.tabs.sendMessage(tabId, message, (response) => {
        clearTimeout(timeoutId);

        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }

        if (response?.error) {
          reject(new Error(response.error));
          return;
        }

        if (response?.content) {
          resolve(response.content);
        } else {
          reject(new Error('No content in response'));
        }
      });
    });
  }

  async function retryTab(tabId: number, message: any): Promise<string> {
    const retryMessage = { type: 'RETRY', tabId };
    await chrome.tabs.sendMessage(tabId, retryMessage);

    return sendToTabWithTimeout(tabId, message);
  }

  function broadcastToPopup(message: BackgroundMessage) {
    chrome.runtime.sendMessage(message).catch(() => {
      // Popup might not be open, ignore error
    });
  }

  async function stage1Generation(query: string): Promise<{
    chatgpt?: string;
    perplexity?: string;
    gemini?: string;
  }> {
    console.log('CTO LOG: Starting Stage 1 (Generation)');
    currentSession.state = 'generation';
    currentSession.query = query;
    broadcastToPopup({ type: 'STATE_UPDATE', state: 'generation' });

    const generationPrompt = {
      type: 'GENERATE',
      query: query,
    };

    const responsePromises: Promise<string>[] = [];

    if (currentSession.chatgpt1) {
      console.log('CTO LOG: Focusing ChatGPT tab', currentSession.chatgpt1);
      await chrome.tabs.update(currentSession.chatgpt1, { active: true });
      await new Promise((resolve) => setTimeout(resolve, 500));
      console.log('CTO LOG: Sending GENERATE to ChatGPT tab', currentSession.chatgpt1);
      responsePromises.push(
        sendToTabWithTimeout(currentSession.chatgpt1, generationPrompt).catch(
          async (error) => {
            if (error.message === 'Timeout' && currentSession.chatgpt1) {
              return retryTab(currentSession.chatgpt1, generationPrompt);
            }
            throw error;
          }
        )
      );
    } else {
      responsePromises.push(Promise.reject(new Error('ChatGPT tab not found')));
    }

    if (currentSession.perplexity) {
      console.log('CTO LOG: Focusing Perplexity tab', currentSession.perplexity);
      await chrome.tabs.update(currentSession.perplexity, { active: true });
      await new Promise((resolve) => setTimeout(resolve, 500));
      console.log('CTO LOG: Sending GENERATE to Perplexity tab', currentSession.perplexity);
      responsePromises.push(
        sendToTabWithTimeout(currentSession.perplexity, generationPrompt).catch(
          async (error) => {
            if (error.message === 'Timeout' && currentSession.perplexity) {
              return retryTab(currentSession.perplexity, generationPrompt);
            }
            throw error;
          }
        )
      );
    } else {
      responsePromises.push(Promise.reject(new Error('Perplexity tab not found')));
    }

    if (currentSession.gemini) {
      console.log('CTO LOG: Focusing Gemini tab', currentSession.gemini);
      await chrome.tabs.update(currentSession.gemini, { active: true });
      await new Promise((resolve) => setTimeout(resolve, 500));
      console.log('CTO LOG: Sending GENERATE to Gemini tab', currentSession.gemini);
      responsePromises.push(
        sendToTabWithTimeout(currentSession.gemini, generationPrompt).catch(
          async (error) => {
            if (error.message === 'Timeout' && currentSession.gemini) {
              return retryTab(currentSession.gemini, generationPrompt);
            }
            throw error;
          }
        )
      );
    } else {
      responsePromises.push(Promise.reject(new Error('Gemini tab not found')));
    }

    const results = await Promise.allSettled(responsePromises);

    const responses: {
      chatgpt?: string;
      perplexity?: string;
      gemini?: string;
    } = {};

    if (results[0].status === 'fulfilled') {
      responses.chatgpt = results[0].value;
    }
    if (results[1].status === 'fulfilled') {
      responses.perplexity = results[1].value;
    }
    if (results[2].status === 'fulfilled') {
      responses.gemini = results[2].value;
    }

    currentSession.responses = responses;
    broadcastToPopup({ type: 'STATE_UPDATE', state: 'generation', responses });
    return responses;
  }

  async function stage2Review(): Promise<{
    chatgpt?: string;
    perplexity?: string;
    gemini?: string;
  }> {
    console.log('CTO LOG: Starting Stage 2 (Review)');
    currentSession.state = 'review';
    broadcastToPopup({ type: 'STATE_UPDATE', state: 'review' });

    if (!currentSession.responses) {
      throw new Error('No responses available for review');
    }

    const { chatgpt, perplexity, gemini } = currentSession.responses;
    const responses = [chatgpt, perplexity, gemini].filter(Boolean) as string[];

    if (responses.length < 2) {
      throw new Error('Need at least 2 responses for review');
    }

    const anonymized = responses.map(anonymizeForReview);
    const labels = ['Model A', 'Model B', 'Model C'].slice(0, anonymized.length);

    const reviewPromises: Promise<string>[] = [];

    if (currentSession.chatgpt1 && chatgpt) {
      const otherResponses = anonymized
        .map((r, i) => `${labels[i]}: ${r}`)
        .filter((_, i) => responses[i] !== chatgpt)
        .join('\n\n');

      const reviewPrompt = {
        type: 'REVIEW',
        responses: otherResponses,
      };

      reviewPromises.push(
        sendToTabWithTimeout(currentSession.chatgpt1, reviewPrompt).catch(
          async (error) => {
            if (error.message === 'Timeout' && currentSession.chatgpt1) {
              return retryTab(currentSession.chatgpt1, reviewPrompt);
            }
            throw error;
          }
        )
      );
    } else {
      reviewPromises.push(Promise.reject(new Error('ChatGPT tab not available')));
    }

    if (currentSession.perplexity && perplexity) {
      const otherResponses = anonymized
        .map((r, i) => `${labels[i]}: ${r}`)
        .filter((_, i) => responses[i] !== perplexity)
        .join('\n\n');

      const reviewPrompt = {
        type: 'REVIEW',
        responses: otherResponses,
      };

      reviewPromises.push(
        sendToTabWithTimeout(currentSession.perplexity, reviewPrompt).catch(
          async (error) => {
            if (error.message === 'Timeout' && currentSession.perplexity) {
              return retryTab(currentSession.perplexity, reviewPrompt);
            }
            throw error;
          }
        )
      );
    } else {
      reviewPromises.push(Promise.reject(new Error('Perplexity tab not available')));
    }

    if (currentSession.gemini && gemini) {
      const otherResponses = anonymized
        .map((r, i) => `${labels[i]}: ${r}`)
        .filter((_, i) => responses[i] !== gemini)
        .join('\n\n');

      const reviewPrompt = {
        type: 'REVIEW',
        responses: otherResponses,
      };

      reviewPromises.push(
        sendToTabWithTimeout(currentSession.gemini, reviewPrompt).catch(
          async (error) => {
            if (error.message === 'Timeout' && currentSession.gemini) {
              return retryTab(currentSession.gemini, reviewPrompt);
            }
            throw error;
          }
        )
      );
    } else {
      reviewPromises.push(Promise.reject(new Error('Gemini tab not available')));
    }

    const results = await Promise.allSettled(reviewPromises);

    const reviews: {
      chatgpt?: string;
      perplexity?: string;
      gemini?: string;
    } = {};

    if (results[0].status === 'fulfilled') {
      reviews.chatgpt = results[0].value;
    }
    if (results[1].status === 'fulfilled') {
      reviews.perplexity = results[1].value;
    }
    if (results[2].status === 'fulfilled') {
      reviews.gemini = results[2].value;
    }

    currentSession.reviews = reviews;
    broadcastToPopup({ type: 'STATE_UPDATE', state: 'review', reviews });
    return reviews;
  }

  async function stage3Synthesis(): Promise<string> {
    console.log('CTO LOG: Starting Stage 3 (Synthesis)');
    currentSession.state = 'synthesis';
    broadcastToPopup({ type: 'STATE_UPDATE', state: 'synthesis' });

    if (!currentSession.responses || !currentSession.reviews) {
      throw new Error('Missing responses or reviews for synthesis');
    }

    const synthesisContent = createSynthesisPrompt(
      currentSession.responses,
      currentSession.reviews
    );

    const synthesisPrompt = {
      type: 'SYNTHESIS',
      content: synthesisContent,
    };

    if (!currentSession.chatgpt2) {
      throw new Error('Chairman ChatGPT tab not found');
    }

    const finalAnswer = await sendToTabWithTimeout(
      currentSession.chatgpt2,
      synthesisPrompt
    ).catch(async (error) => {
      if (error.message === 'Timeout' && currentSession.chatgpt2) {
        return retryTab(currentSession.chatgpt2, synthesisPrompt);
      }
      throw error;
    });

    currentSession.finalAnswer = finalAnswer;
    currentSession.state = 'complete';

    await chrome.storage.local.set({
      [`session_${Date.now()}`]: {
        query: currentSession.query,
        responses: currentSession.responses,
        reviews: currentSession.reviews,
        finalAnswer: currentSession.finalAnswer,
        timestamp: Date.now(),
      },
    });

    broadcastToPopup({
      type: 'STATE_UPDATE',
      state: 'complete',
      finalAnswer: finalAnswer,
    });

    return finalAnswer;
  }

  async function executePipeline(query: string) {
    try {
      startHeartbeat();

      const tabs = await findTabsForCouncil();
      if ('error' in tabs) {
        broadcastToPopup({
          type: 'ERROR',
          message: tabs.error,
        });
        if (heartbeatInterval) {
          clearInterval(heartbeatInterval);
          heartbeatInterval = null;
        }
        return;
      }

      currentSession = { ...tabs, state: 'idle' };

      await stage1Generation(query);
      await stage2Review();
      await stage3Synthesis();

      currentSession = { state: 'idle' };
      if (heartbeatInterval) {
        clearInterval(heartbeatInterval);
        heartbeatInterval = null;
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      broadcastToPopup({
        type: 'ERROR',
        message: errorMessage,
      });
      currentSession = { state: 'idle' };
      if (heartbeatInterval) {
        clearInterval(heartbeatInterval);
        heartbeatInterval = null;
      }
    }
  }

  chrome.runtime.onMessage.addListener(
    (message: StartCouncilMessage | RequestCurrentStateMessage, sender, sendResponse) => {
      if (message.type === 'REQUEST_CURRENT_STATE') {
        sendResponse(currentSession);
        return true;
      }

      if (message.type === 'START_COUNCIL') {
        if (currentSession.state !== 'idle') {
          sendResponse({ error: 'Pipeline already running' });
          return;
        }

        executePipeline(message.query);
        sendResponse({ success: true });
      }
      return true;
    }
  );
});
