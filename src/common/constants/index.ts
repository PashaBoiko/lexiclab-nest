/**
 * Supported languages in the application.
 * Used for language selection in user profiles and collections.
 */
export const SUPPORTED_LANGUAGES = [
  { code: 'en', name: 'English', nativeName: 'English' },
  { code: 'uk', name: 'Ukrainian', nativeName: 'Українська' },
  { code: 'es', name: 'Spanish', nativeName: 'Español' },
  { code: 'fr', name: 'French', nativeName: 'Français' },
  { code: 'de', name: 'German', nativeName: 'Deutsch' },
];

/**
 * Quiz configuration constants.
 * These values match the legacy Express API behavior.
 */
export const QUIZ_CONFIG = {
  limitOfCorrectAnswers: 10,
  quizAmountOfQuestions: 8,
};

/**
 * Question types supported in quizzes.
 */
export const QUESTION_TYPES = [
  {
    value: 'selectQuestion',
    title: 'Select Question',
  },
];

/**
 * Training module configuration constants.
 * These values define the constraints and settings for the translation practice feature.
 */
export const TRAINING_CONFIG = {
  /**
   * Fixed number of sentences to generate per training session.
   * The number of word IDs required is calculated as: wordsPerSentence × sentencesPerSession
   *
   * Examples:
   * - wordsPerSentence: 1 → 1 × 3 = 3 word IDs required
   * - wordsPerSentence: 2 → 2 × 3 = 6 word IDs required
   * - wordsPerSentence: 3 → 3 × 3 = 9 word IDs required
   */
  sentencesPerSession: 3,
};
