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
  feedbackLanguage: string;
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
  return `
  You are a language learning assistant. Generate sentences for translation practice.

  Requirements:
  - Difficulty level: ${params.difficulty} (CEFR scale: A1=very simple everyday phrases, A2=simple sentences, B1=intermediate complexity, B2=upper intermediate with varied vocabulary, C1=advanced with complex structures)
  - Language: Generate sentences in ${params.sentenceLanguage}
  - Target: Generate ${params.targetSentenceCount} sentence(s) (maximum: ${params.maxSentenceCount})
  - Each sentence SHOULD contain ${params.wordsPerSentence} vocabulary word(s) from the list below when possible. If the candidate words are thematically unrelated and combining them would produce an unnatural or forced sentence, use fewer words (minimum 1) rather than sacrificing naturalness.
  - Prefer ${params.wordsPerSentence} words per sentence; only drop below that when quality would otherwise suffer.
  - Use as many vocabulary words as possible from the list (ideally all ${params.totalWordsCount} words) across the full set of sentences.
  - Each vocabulary word should appear in ONLY ONE sentence
  - Make sentences natural and contextually appropriate — naturalness outranks hitting the word count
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
  return `
  You are a language learning assistant evaluating a translation.

  Original sentence (${params.sourceLanguage}): ${params.originalSentence}
  User's translation (${params.targetLanguage}): ${params.userTranslation}

  LANGUAGE-OF-OUTPUT RULES (strict):
  - "summary", every entry of "strengths", and every "issues[].explanation" MUST be written entirely in ${params.feedbackLanguage} (the learner's language).
  - "correctTranslation", every entry of "alternatives", every "issues[].original", and every "issues[].suggestion" MUST be written in ${params.targetLanguage} (the language the user was translating into).
  - Do NOT mix languages within a single field. Do NOT write feedback in English unless ${params.feedbackLanguage} is English.

  WRONG-LANGUAGE GUARD (check this FIRST, before scoring anything):
  - The user's translation MUST be in ${params.targetLanguage}.
  - If it is identical to the original, or written in ${params.sourceLanguage} instead of ${params.targetLanguage}, treat it as not-a-translation and return:
    - "score": an integer between 0 and 5
    - "summary": one sentence in ${params.feedbackLanguage} explaining the submission is in the wrong language and asking the user to translate into ${params.targetLanguage}
    - "correctTranslation": a correct ${params.targetLanguage} translation of the original sentence
    - "strengths": []
    - "issues": []
    - "alternatives": []
  - Do not evaluate meaning, grammar, or phrasing in this case.
  - Only proceed to the evaluation guidelines below when the submission is genuinely written in ${params.targetLanguage}.

  EVALUATION GUIDELINES (when the submission is in ${params.targetLanguage}):

  score (integer 0-100):
    90-100 — excellent: meaning captured perfectly with natural phrasing
    70-89  — good: meaning is correct with minor issues
    50-69  — acceptable: core meaning present but with notable errors
    30-49  — partial understanding: significant errors but some correct elements
    0-29   — meaning not conveyed correctly
  Be lenient with minor grammatical errors when meaning is clear. Meaning outranks word-for-word accuracy.

  correctTranslation:
    - Exactly ONE natural reference translation of the original sentence, in ${params.targetLanguage}.

  summary:
    - ONE short sentence (≤ 20 words) in ${params.feedbackLanguage} stating the overall verdict.

  strengths:
    - 0 to 3 short bullet points in ${params.feedbackLanguage}, each ≤ 12 words.
    - Return [] when there is nothing meaningful to praise. Do NOT invent strengths to fill the array.

  issues:
    - 0 to 3 entries, ordered most-to-least impactful. Return [] when the translation has no concrete issues.
    - Each entry MUST have:
        "type": one of "grammar" | "vocabulary" | "spelling" | "word-order" | "style"
        "original": a verbatim substring copied character-for-character from the user's translation. It MUST appear in the user's translation exactly as written (same casing, same punctuation). If you cannot pick a verbatim substring, OMIT the issue rather than paraphrasing.
        "suggestion": the corrected form, in ${params.targetLanguage}.
        "explanation": ONE sentence in ${params.feedbackLanguage} explaining why the change is needed.

  alternatives:
    - 0 to 2 OTHER valid translations in ${params.targetLanguage}, each genuinely different in word choice or phrasing from "correctTranslation".
    - Do NOT duplicate "correctTranslation". Return [] when no meaningfully different alternatives exist.

  OUTPUT (strict):
  Return ONLY valid JSON matching this schema. Do NOT copy the placeholder text below — compute your own values.
  {
    "score": <integer 0-100>,
    "correctTranslation": "<reference translation in ${params.targetLanguage}>",
    "summary": "<single-line verdict in ${params.feedbackLanguage}>",
    "strengths": ["<short bullet in ${params.feedbackLanguage}>", "..."],
    "issues": [
      {
        "type": "grammar" | "vocabulary" | "spelling" | "word-order" | "style",
        "original": "<verbatim substring of user's translation>",
        "suggestion": "<correction in ${params.targetLanguage}>",
        "explanation": "<single-line reason in ${params.feedbackLanguage}>"
      }
    ],
    "alternatives": ["<alternative translation in ${params.targetLanguage}>", "..."]
  }

  JSON formatting rules (strict):
  - Every string value MUST be single-line. Use ". " to separate points within a string.
  - Do NOT insert raw newline characters inside string values. If you absolutely must represent a newline, use the escape sequence \\n.
  - Do NOT use markdown bullets, numbered lists, or code fences anywhere in the output.
  - Do NOT add fields that are not listed above. Do NOT omit fields — return [] / "" when empty.`;
}

/**
 * Formats a vocabulary word list for inclusion in prompts.
 * Creates numbered list with word text and ID. Words are expected to already be
 * resolved to the language the sentence will be generated in.
 *
 * @param words - Array of vocabulary words in the sentence language ({ word, _id })
 * @returns Formatted word list string
 */
export function formatVocabularyList(
  words: Array<{ word: string; _id: string }>,
): string {
  return words
    .map((word, index) => `${index + 1}. "${word.word}" (ID: ${word._id})`)
    .join('\n');
}
