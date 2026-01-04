export function wrapGenerationPrompt(query: string, wordLimit: number = 200): string {
  return `Please answer the following question in ${wordLimit} words or less:\n\n${query}`;
}

export function createReviewPrompt(
  responseA: string,
  responseB: string,
  rubric?: string
): string {
  const defaultRubric = `
Please review and critique the following two responses. Consider:
1. Accuracy and factual correctness
2. Clarity and coherence
3. Completeness
4. Any potential biases or issues

Provide a structured review ranking which response is better and why.
`.trim();

  const reviewRubric = rubric || defaultRubric;

  return `${reviewRubric}

Response A:
${responseA}

Response B:
${responseB}

Please provide your review and ranking.`;
}

export function createSynthesisPrompt(
  responses: { chatgpt?: string; perplexity?: string; gemini?: string },
  reviews: { chatgpt?: string; perplexity?: string; gemini?: string }
): string {
  const responsesText = `
Original Responses:

ChatGPT Response:
${responses.chatgpt || 'Not available'}

Perplexity Response:
${responses.perplexity || 'Not available'}

Gemini Response:
${responses.gemini || 'Not available'}
`.trim();

  const reviewsText = `
Peer Reviews:

ChatGPT's Review:
${reviews.chatgpt || 'Not available'}

Perplexity's Review:
${reviews.perplexity || 'Not available'}

Gemini's Review:
${reviews.gemini || 'Not available'}
`.trim();

  return `You are the Chairman of an LLM Council. Three AI models (ChatGPT, Perplexity, and Gemini) have provided responses to a user query, and then reviewed each other's responses.

${responsesText}

${reviewsText}

Your task is to synthesize these responses and reviews into a final executive answer that:
1. Incorporates the best insights from all three responses
2. Addresses any concerns raised in the peer reviews
3. Provides a comprehensive, accurate, and well-structured final answer
4. Is clear and actionable

Please provide the final executive answer:`;
}

