export type ArticleLevel = "normal" | "hard" | "expert";

export interface Article {
  id: string;
  level: ArticleLevel;
  title: string;
  /** The letter that picks it on the start screen, unique within its level. */
  key: string;
  /** Where the text comes from, for the ones that aren't written for this game. */
  source?: string;
  /** Letters, spaces, commas and periods only, ending with a period (a test checks this). */
  text: string;
}

/** About 15, 40 and 80 words. Starting values, to be tuned after playtests (issue #8). */
export const ARTICLES: readonly Article[] = [
  {
    id: "rain",
    level: "normal",
    title: "Morning Rain",
    key: "M",
    text: "It rained all morning, so I stayed in bed, drank warm tea, and read a book.",
  },
  {
    id: "keys",
    level: "normal",
    title: "Lost Keys",
    key: "L",
    text: "I looked for my keys all over the house. They were in my hand.",
  },
  {
    id: "cat",
    level: "normal",
    title: "The Cat",
    key: "C",
    text: "My cat sleeps all day, eats at six, and runs around the house all night.",
  },
  {
    id: "early",
    level: "normal",
    title: "Early to Bed",
    key: "E",
    source: "Proverb",
    text: "Early to bed and early to rise makes a man healthy, wealthy, and wise.",
  },
  {
    id: "bus",
    level: "hard",
    title: "The Wrong Bus",
    key: "B",
    text:
      "Last Monday I took the wrong bus to work. I did not notice until I saw the sea. " +
      "I called my boss, bought an ice cream, and sat on the beach. It was the best Monday of the year.",
  },
  {
    id: "soup",
    level: "hard",
    title: "Too Much Salt",
    key: "S",
    text:
      "My father makes soup every Sunday. He never uses a recipe, and he always adds too much salt. " +
      "We drink a lot of water, smile, and ask for more. I hope he never learns how to fix it.",
  },
  {
    id: "woods",
    level: "hard",
    title: "I Went to the Woods",
    key: "W",
    source: "Henry David Thoreau, Walden (1854)",
    text:
      "I went to the woods because I wished to live deliberately, to front only the essential facts of life, " +
      "and see if I could not learn what it had to teach, and not, when I came to die, discover that I had not lived.",
  },
  {
    id: "neighbor",
    level: "expert",
    title: "The Piano Next Door",
    key: "P",
    text:
      "The woman next door plays the piano every evening at seven. She always plays the same song, " +
      "and she always stops at the same place. For two years I waited for the end. " +
      "Last night I knocked on her door and asked her about it. She laughed and said that the last page was lost " +
      "when she moved here. This morning I found the music in a small shop, and tonight I will leave it at her door.",
  },
  {
    id: "tortoise",
    level: "expert",
    title: "Tortoise and Hare",
    key: "T",
    source: "Retold from Aesop",
    text:
      "A hare laughed at a tortoise for being so slow. The tortoise smiled and asked for a race. " +
      "The hare ran far ahead, saw nobody behind him, and lay down under a tree to sleep. " +
      "The tortoise kept walking, one small step at a time, and passed him without a sound. " +
      "When the hare woke up, he ran as fast as he could, but the tortoise was already at the finish line, eating some grass.",
  },
];

export function wordCount(text: string): number {
  return text.split(" ").length;
}
