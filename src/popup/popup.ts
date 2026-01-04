interface BackgroundMessage {
  type: 'STATE_UPDATE' | 'ERROR';
  state?: 'idle' | 'generation' | 'review' | 'synthesis' | 'complete';
  responses?: { chatgpt?: string; perplexity?: string; gemini?: string };
  reviews?: { chatgpt?: string; perplexity?: string; gemini?: string };
  finalAnswer?: string;
  message?: string;
}

interface StartCouncilMessage {
  type: 'START_COUNCIL';
  query: string;
}

interface RequestCurrentStateMessage {
  type: 'REQUEST_CURRENT_STATE';
}

interface CurrentSessionState {
  chatgpt1?: number;
  chatgpt2?: number;
  perplexity?: number;
  gemini?: number;
  state: 'idle' | 'generation' | 'review' | 'synthesis' | 'complete';
  query?: string;
  responses?: { chatgpt?: string; perplexity?: string; gemini?: string };
  reviews?: { chatgpt?: string; perplexity?: string; gemini?: string };
  finalAnswer?: string;
}

interface Session {
  query: string;
  responses: { chatgpt?: string; perplexity?: string; gemini?: string };
  reviews: { chatgpt?: string; perplexity?: string; gemini?: string };
  finalAnswer?: string;
  timestamp: number;
}

let currentState: 'idle' | 'generation' | 'review' | 'synthesis' | 'complete' = 'idle';
let currentResponses: { chatgpt?: string; perplexity?: string; gemini?: string } = {};
let currentReviews: { chatgpt?: string; perplexity?: string; gemini?: string } = {};

const queryInput = document.getElementById('queryInput') as HTMLTextAreaElement;
const startButton = document.getElementById('startButton') as HTMLButtonElement;
const errorMessage = document.getElementById('errorMessage') as HTMLDivElement;
const councilContent = document.getElementById('councilContent') as HTMLDivElement;
const chatgptResponse = document.getElementById('chatgptResponse') as HTMLDivElement;
const perplexityResponse = document.getElementById('perplexityResponse') as HTMLDivElement;
const geminiResponse = document.getElementById('geminiResponse') as HTMLDivElement;
const historyContent = document.getElementById('historyContent') as HTMLDivElement;

const tabButtons = document.querySelectorAll('.tab-button');
const tabPanes = document.querySelectorAll('.tab-pane');

function updateProgressStepper(state: string) {
  const steps = document.querySelectorAll('.step');
  steps.forEach((step, index) => {
    const stepNum = index + 1;
    const stepElement = step as HTMLElement;

    if (state === 'generation' && stepNum === 1) {
      stepElement.classList.add('active');
    } else if (state === 'review' && stepNum <= 2) {
      stepElement.classList.add('active');
    } else if (state === 'synthesis' && stepNum <= 3) {
      stepElement.classList.add('active');
    } else if (state === 'complete') {
      stepElement.classList.add('active', 'complete');
    } else {
      stepElement.classList.remove('active', 'complete');
    }
  });
}

function updateUI() {
  if (currentState === 'idle') {
    startButton.disabled = false;
    startButton.textContent = 'Start Council';
  } else {
    startButton.disabled = true;
    startButton.textContent = 'Processing...';
  }

  updateProgressStepper(currentState);

  if (currentResponses.chatgpt) {
    chatgptResponse.textContent = currentResponses.chatgpt;
  }
  if (currentResponses.perplexity) {
    perplexityResponse.textContent = currentResponses.perplexity;
  }
  if (currentResponses.gemini) {
    geminiResponse.textContent = currentResponses.gemini;
  }
}

function syncWithCurrentSession(session: CurrentSessionState) {
  if (session.state && session.state !== 'idle') {
    currentState = session.state;
    
    if (session.responses) {
      currentResponses = session.responses;
    }
    
    if (session.reviews) {
      currentReviews = session.reviews;
    }
    
    if (session.finalAnswer) {
      councilContent.innerHTML = `<div class="final-answer">${session.finalAnswer.replace(/\n/g, '<br>')}</div>`;
    } else if (session.state !== 'idle') {
      councilContent.innerHTML = '<p class="placeholder">Processing...</p>';
    }
    
    updateUI();
  }
}

function initializePopup() {
  chrome.storage.local.get(['queryDraft'], (items) => {
    if (items.queryDraft) {
      queryInput.value = items.queryDraft;
    }
  });

  const requestMessage: RequestCurrentStateMessage = {
    type: 'REQUEST_CURRENT_STATE',
  };

  chrome.runtime.sendMessage(requestMessage, (session: CurrentSessionState) => {
    if (chrome.runtime.lastError) {
      console.error('Error requesting current state:', chrome.runtime.lastError);
      return;
    }

    if (session) {
      syncWithCurrentSession(session);

      if (session.state && session.state !== 'idle' && session.state !== 'complete') {
        const pollInterval = setInterval(() => {
          chrome.runtime.sendMessage(requestMessage, (updatedSession: CurrentSessionState) => {
            if (chrome.runtime.lastError) {
              clearInterval(pollInterval);
              return;
            }

            if (updatedSession) {
              syncWithCurrentSession(updatedSession);

              if (updatedSession.state === 'idle' || updatedSession.state === 'complete') {
                clearInterval(pollInterval);
              }
            }
          });
        }, 500);
      }
    }
  });
}

function handleBackgroundMessage(message: BackgroundMessage) {
  if (message.type === 'STATE_UPDATE') {
    if (message.state) {
      currentState = message.state;
    }
    if (message.responses) {
      currentResponses = message.responses;
    }
    if (message.reviews) {
      currentReviews = message.reviews;
    }
    if (message.finalAnswer) {
      councilContent.innerHTML = `<div class="final-answer">${message.finalAnswer.replace(/\n/g, '<br>')}</div>`;
    }
    updateUI();
  } else if (message.type === 'ERROR') {
    errorMessage.textContent = message.message || 'An error occurred';
    errorMessage.style.display = 'block';
    currentState = 'idle';
    updateUI();
  }
}

function loadHistory() {
  chrome.storage.local.get(null, (items) => {
    const sessions: Array<{ key: string; session: Session }> = [];

    for (const [key, value] of Object.entries(items)) {
      if (key.startsWith('session_')) {
        sessions.push({ key, session: value as Session });
      }
    }

    sessions.sort((a, b) => b.session.timestamp - a.session.timestamp);

    if (sessions.length === 0) {
      historyContent.innerHTML = '<p class="placeholder">No history yet</p>';
      return;
    }

    const historyHTML = sessions
      .map(({ session }) => {
        const date = new Date(session.timestamp).toLocaleString();
        return `
          <div class="history-item">
            <div class="history-header">
              <strong>${session.query.substring(0, 50)}${session.query.length > 50 ? '...' : ''}</strong>
              <span class="history-date">${date}</span>
            </div>
            ${session.finalAnswer ? `<div class="history-answer">${session.finalAnswer.substring(0, 200)}${session.finalAnswer.length > 200 ? '...' : ''}</div>` : ''}
          </div>
        `;
      })
      .join('');

    historyContent.innerHTML = historyHTML;
  });
}

tabButtons.forEach((button) => {
  button.addEventListener('click', () => {
    const tabName = button.getAttribute('data-tab');

    tabButtons.forEach((btn) => btn.classList.remove('active'));
    tabPanes.forEach((pane) => pane.classList.remove('active'));

    button.classList.add('active');
    const targetPane = document.getElementById(`${tabName}Tab`);
    if (targetPane) {
      targetPane.classList.add('active');
    }

    if (tabName === 'history') {
      loadHistory();
    }
  });
});

queryInput.addEventListener('input', () => {
  chrome.storage.local.set({ queryDraft: queryInput.value });
});

startButton.addEventListener('click', () => {
  const query = queryInput.value.trim();
  if (!query) {
    errorMessage.textContent = 'Please enter a question';
    errorMessage.style.display = 'block';
    return;
  }

  chrome.storage.local.remove('queryDraft');

  errorMessage.style.display = 'none';
  currentState = 'generation';
  currentResponses = {};
  currentReviews = {};
  councilContent.innerHTML = '<p class="placeholder">Processing...</p>';

  const message: StartCouncilMessage = {
    type: 'START_COUNCIL',
    query: query,
  };

  chrome.runtime.sendMessage(message, (response) => {
    if (chrome.runtime.lastError) {
      errorMessage.textContent = chrome.runtime.lastError.message;
      errorMessage.style.display = 'block';
      currentState = 'idle';
      updateUI();
    } else if (response?.error) {
      errorMessage.textContent = response.error;
      errorMessage.style.display = 'block';
      currentState = 'idle';
      updateUI();
    }
  });
});

chrome.runtime.onMessage.addListener((message: BackgroundMessage) => {
  handleBackgroundMessage(message);
});

initializePopup();
loadHistory();

