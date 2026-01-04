export function anonymizeResponse(text: string): string {
  let anonymized = text;

  const patterns = [
    /I am (an AI|a language model|ChatGPT|Claude|Gemini|Perplexity|an AI assistant)/gi,
    /As (an AI|a language model|ChatGPT|Claude|Gemini|Perplexity|an AI assistant)/gi,
    /I'm (an AI|a language model|ChatGPT|Claude|Gemini|Perplexity|an AI assistant)/gi,
    /(OpenAI|Google|Anthropic|Perplexity)'s (AI|language model|assistant|AI assistant)/gi,
    /created by (OpenAI|Google|Anthropic|Perplexity)/gi,
    /developed by (OpenAI|Google|Anthropic|Perplexity)/gi,
    /powered by (OpenAI|Google|Anthropic|Perplexity)/gi,
    /(OpenAI|Google|Anthropic|Perplexity) (AI|model|assistant)/gi,
    /I was (created|developed|trained) by (OpenAI|Google|Anthropic|Perplexity)/gi,
    /(ChatGPT|Claude|Gemini|Perplexity) here/gi,
    /This is (ChatGPT|Claude|Gemini|Perplexity)/gi,
  ];

  patterns.forEach((pattern) => {
    anonymized = anonymized.replace(pattern, '');
  });

  return anonymized.trim().replace(/\s+/g, ' ');
}

export function stripMetadata(text: string): string {
  let cleaned = text;

  const metadataPatterns = [
    /\d{1,2}\/\d{1,2}\/\d{4}/g,
    /\d{1,2}:\d{2}(:\d{2})?/g,
    /\[Source:.*?\]/gi,
    /\(Source:.*?\)/gi,
    /https?:\/\/[^\s]+/g,
    /@\w+/g,
  ];

  metadataPatterns.forEach((pattern) => {
    cleaned = cleaned.replace(pattern, '');
  });

  return cleaned.trim();
}

export function anonymizeForReview(text: string): string {
  const anonymized = anonymizeResponse(text);
  return stripMetadata(anonymized);
}

