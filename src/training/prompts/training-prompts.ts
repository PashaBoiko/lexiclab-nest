/**
 * Prompt builders for training AI operations.
 * Contains all prompt templates and building logic for sentence generation and translation validation.
 */

/**
 * Parameters for building a sentence generation prompt.
 */
export interface SentenceGenerationPromptParams {
  difficulty: string;
  sentenceLanguage: string;
  wordsPerSentence: number;
  targetSentenceCount: number;
  maxSentenceCount: number;
  totalWordsCount: number;
  wordList: string;
}

/**
 * Parameters for building a translation validation prompt.
 */
export interface TranslationValidationPromptParams {
  originalSentence: string;
  userTranslation: string;
  sourceLanguage: string;
  targetLanguage: string;
}

/**
 * Builds a prompt for AI-powered sentence generation.
 * Creates sentences at specified CEFR difficulty level using vocabulary words.
 *
 * @param params - Prompt building parameters
 * @returns Complete prompt string ready for AI model
 */
export function buildSentenceGenerationPrompt(
  params: SentenceGenerationPromptParams,
): string {
  return `You are a language learning assistant. Generate sentences for translation practice.

Requirements:
- Difficulty level: ${params.difficulty} (CEFR scale: A1=very simple everyday phrases, A2=simple sentences, B1=intermediate complexity, B2=upper intermediate with varied vocabulary, C1=advanced with complex structures)
- Language: Generate sentences in ${params.sentenceLanguage}
- Target: Generate ${params.targetSentenceCount} sentence(s) (maximum: ${params.maxSentenceCount})
- Each sentence MUST contain exactly ${params.wordsPerSentence} vocabulary word(s) from the list below
- Use as many vocabulary words as possible from the list (ideally all ${params.totalWordsCount} words)
- Each vocabulary word should appear in ONLY ONE sentence
- Make sentences natural and contextually appropriate
- Sentences should be practical and useful for language learners

Vocabulary words to use (${params.totalWordsCount} total):
${params.wordList}

IMPORTANT: Return ONLY valid JSON, no other text or explanation. Format:
{
  "sentences": [
    {
      "sentence": "The exact sentence text here.",
      "targetWords": [
        { "word": "vocabulary", "startIndex": 4, "endIndex": 14 }
      ],
      "wordIds": ["word_id_1"]
    }
  ]
}

Rules for targetWords array:
- startIndex is the 0-based character position where the word starts in the sentence
- endIndex is the position after the last character (exclusive, like substring)
- The word field must match exactly what appears in the sentence (including case)
- Include one entry for each vocabulary word used in the sentence
- The wordIds array must contain the IDs of the vocabulary words used

Example: If sentence is "Hello world" and "Hello" is at position 0-5, use {"word": "Hello", "startIndex": 0, "endIndex": 5}

Note: If you cannot use all ${params.totalWordsCount} vocabulary words while maintaining ${params.wordsPerSentence} word(s) per sentence and natural sentence quality, generate fewer sentences. Quality over quantity.`;
}

/**
 * Builds a prompt for AI-powered translation validation.
 * Evaluates user translation semantically with scoring and constructive feedback.
 *
 * @param params - Prompt building parameters
 * @returns Complete prompt string ready for AI model
 */
export function buildTranslationValidationPrompt(
  params: TranslationValidationPromptParams,
): string {
  return `You are a language learning assistant evaluating a translation.

Original sentence (${params.sourceLanguage}): ${params.originalSentence}
User's translation (${params.targetLanguage}): ${params.userTranslation}

Evaluate the translation and provide:
1. A score from 0-100 based on:
   - Accuracy of meaning (most important)
   - Grammar and sentence structure
   - Natural language usage
2. Constructive feedback explaining what was good and what could be improved

Scoring guidelines:
- 90-100: Excellent translation, captures meaning perfectly with natural phrasing
- 70-89: Good translation, meaning is correct with minor issues
- 50-69: Acceptable, core meaning present but with notable errors
- 30-49: Partial understanding, significant errors but some correct elements
- 0-29: Major errors, meaning not conveyed correctly

Be encouraging and constructive. Focus on meaning over word-for-word accuracy.
Minor grammatical errors should not heavily penalize the score if meaning is clear.

IMPORTANT: Return ONLY valid JSON, no other text. Format:
{
  "score": 85,
  "feedback": "Your feedback here..."
}`;
}

/**
 * Formats a vocabulary word list for inclusion in prompts.
 * Creates numbered list with word text and ID.
 *
 * @param words - Array of vocabulary words
 * @param useNativeWords - Whether to use native field (true) or target field (false)
 * @returns Formatted word list string
 */
export function formatVocabularyList(
  words: Array<{ native: string; target: string; _id: string }>,
  useNativeWords: boolean,
): string {
  return words
    .map(
      (word, index) =>
        `${index + 1}. "${useNativeWords ? word.native : word.target}" (ID: ${word._id})`,
    )
    .join('\n');
}
