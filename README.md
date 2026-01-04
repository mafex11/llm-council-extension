# LLM Council Chrome Extension

A multi-agent orchestration tool that uses four open browser tabs (ChatGPT, Perplexity, Gemini, and a 4th ChatGPT tab as "Chairman") to achieve consensus on user queries through a 3-stage pipeline.

## Features

- **3-Stage Pipeline**: Generation → Blind Peer Review → Chairman Synthesis
- **Tab Management**: Automatically finds and locks required tabs
- **Concurrent Execution**: Parallel processing with graceful error handling
- **Retry Logic**: Automatic retry on timeout (45 seconds)
- **Session History**: Save and review previous council sessions
- **Anonymization**: Strips AI self-identifiers for blind peer review

## Setup

1. Install dependencies:
```bash
npm install
```

2. Build the extension:
```bash
npm run build
```

3. Load the extension in Chrome:
   - Open Chrome and navigate to `chrome://extensions/`
   - Enable "Developer mode"
   - Click "Load unpacked"
   - Select the `.output` directory

## Development

Run in development mode with hot reload:
```bash
npm run dev
```

## Usage

1. Open 4 browser tabs:
   - 2 ChatGPT tabs (chatgpt.com)
   - 1 Perplexity tab (perplexity.ai)
   - 1 Gemini tab (gemini.google.com)

2. Open the extension popup

3. Enter your question and click "Start Council"

4. The extension will:
   - Stage 1: Send your query to ChatGPT, Perplexity, and Gemini
   - Stage 2: Each model reviews the anonymized responses from the other two
   - Stage 3: The Chairman (2nd ChatGPT tab) synthesizes all responses and reviews into a final answer

5. View results in the popup:
   - **Council View**: Final executive answer
   - **Individual View**: Raw responses from each model
   - **History View**: Previous sessions

## Architecture

- `entrypoints/background.ts`: Service worker orchestrator managing the pipeline
- `entrypoints/content.ts`: DOM interaction bridge for each LLM site
- `entrypoints/popup.html/ts`: User interface
- `utils/selectors.ts`: Site-specific DOM selectors
- `utils/anonymizer.ts`: Response anonymization logic
- `utils/prompts.ts`: Prompt templates

## Requirements

- Node.js 18+
- Chrome browser
- 4 open tabs (2 ChatGPT, 1 Perplexity, 1 Gemini)

