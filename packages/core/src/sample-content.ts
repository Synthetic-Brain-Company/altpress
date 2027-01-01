/**
 * The words of the sample posts and the sample page (D-151). Everything here is made up: the town,
 * the bakery, the people. Nothing quotes a real work and no real place or brand is named. The
 * pictures are in `sample-pictures.ts`, and `samples.ts` puts it all on a new site.
 */

type Mark = { type: "link"; attrs: { href: string } } | { type: "italic" };
type Inline = string | { text: string; marks: Mark[] };
interface Block {
  type: string;
  attrs?: Record<string, unknown>;
  content?: unknown[];
}

const text = (part: Inline) =>
  typeof part === "string" ? { type: "text", text: part } : { type: "text", ...part };

const paragraph = (...parts: Inline[]): Block => ({
  type: "paragraph",
  content: parts.map(text),
});
const heading = (words: string): Block => ({
  type: "heading",
  attrs: { level: 2 },
  content: [text(words)],
});
const quote = (words: string): Block => ({ type: "blockquote", content: [paragraph(words)] });
const bullets = (items: string[]): Block => ({
  type: "bulletList",
  content: items.map((item) => ({ type: "listItem", content: [paragraph(item)] })),
});
const link = (words: string, href: string): Inline => ({
  text: words,
  marks: [{ type: "link", attrs: { href } }],
});
const caption = (words: string): Block => paragraph({ text: words, marks: [{ type: "italic" }] });
const doc = (...blocks: Block[]) => ({ type: "doc", content: blocks });

export interface SamplePicture {
  alt: string;
  caption: string;
  filename: string;
}

/** The four pictures of the walk, in the order of `sample-pictures.ts`. */
export const WALK_PICTURES: readonly SamplePicture[] = [
  {
    filename: "lane-in-the-rain.png",
    alt: "A narrow lane between green hills under a grey sky, with rain falling across the picture.",
    caption: "The lane out of town, just after the rain began.",
  },
  {
    filename: "puddles-on-the-path.png",
    alt: "A wet path with three pale puddles and a row of round green trees behind it.",
    caption: "Puddles on the path. I counted three and stepped in one.",
  },
  {
    filename: "bridge-over-the-stream.png",
    alt: "A small stone bridge with a round arch over a blue-grey stream, in the rain.",
    caption: "The bridge at the bottom of the hill.",
  },
  {
    filename: "first-lit-window.png",
    alt: "Two dark houses at dusk with warm yellow windows lit, and light rain falling.",
    caption: "The first lit window, on the way home.",
  },
];

export const SLUGS = {
  welcome: "welcome-to-your-new-site",
  essay: "what-a-small-bakery-teaches-about-doing-one-thing-well",
  walk: "a-walk-in-the-rain",
  issue: "issue-1-three-things-worth-your-time-this-week",
  about: "about",
} as const;

export const CATEGORIES = ["Essays", "Notes"] as const;
export const TAGS = ["craft", "food", "walking", "newsletter"] as const;

export interface SampleItem {
  kind: "post" | "page";
  slug: string;
  title: string;
  subtitle: string;
  category: (typeof CATEGORIES)[number] | null;
  tags: (typeof TAGS)[number][];
  /** How many days before setup it was "published". */
  daysAgo: number;
  /** Hours past midnight of that day, so the times are not all the same. */
  hour: number;
  /** Which of the four pictures is the cover, or null. */
  cover: number | null;
  /** Given the IDs of the four uploaded pictures, the post text. */
  content: (pictures: readonly string[]) => unknown;
}

const welcome = () =>
  doc(
    paragraph(
      "Welcome to your new site. Everything you see here is sample content. We added it so you can see how your site looks with real posts in it: a short note like this one, a long read, a post with pictures, an issue of a newsletter and an About page.",
    ),
    paragraph(
      "None of it is yours, and none of it is sent to anyone. Sample posts stay out of your sitemap, your feeds and search engines, and they are never emailed.",
    ),
    paragraph(
      "Look around. Open a post. Try the search box. Then go to Settings, Site design, and switch between Margin and Concrete to see the same posts in two very different looks.",
    ),
    paragraph(
      "When you are ready, remove the samples. Open your dashboard and press Remove them in the box at the top of Home or Posts. It deletes every sample post, the sample page and their pictures in one go. Your own posts are never touched.",
    ),
    paragraph("Then write your first post."),
  );

const essay = () =>
  doc(
    paragraph(
      "There is a bakery on the corner of the main street in Wren Hollow, a town I made up for this essay. It has no sign worth mentioning, no website and no second shop. It makes bread. I have been thinking about it all month, because it does one thing so well that the rest of us look a little scattered next to it.",
    ),
    heading("Start with one loaf"),
    paragraph(
      "The baker is called Mira. She opens at seven and she is sold out by noon. On the wall behind her there is a short list written in chalk: a tin loaf, a seeded loaf, a sourdough, and on Saturdays a plain bun. That is the whole range. When I asked her why she had never added a cake, she laughed and said she had thought about it once, for about a week.",
    ),
    paragraph(
      "What she did instead was bake the same tin loaf every morning for eleven years. She knows how it behaves in damp weather and in dry. She can tell by the smell of the oven when the crust is a minute from done. None of that knowledge would exist if she had spread herself across twenty things. It only comes from doing one thing again, and then again, and paying attention each time.",
    ),
    heading("The boring part is the point"),
    paragraph(
      "Most of the work in that shop is not interesting to watch. Flour is weighed. Dough is folded. Trays are scrubbed. Mira told me the secret of good bread is that there is no secret, only a set of small jobs done in the right order, on time, every day.",
    ),
    paragraph(
      "I noticed how much I want this to be untrue. I want the clever trick, the shortcut, the one change that lifts everything. In my own work I keep looking for it. The bakery suggests that the trick is the repetition itself. You get good at a thing by doing it on the mornings when you do not feel like it, and by doing it the same careful way when nobody is looking.",
    ),
    quote(
      "Nobody ever praised the tin loaf for being exciting. They praised it for being there, and for being right, every single morning.",
    ),
    paragraph(
      "That sentence came from a customer, not from Mira. She would never say it about herself. She talks about her bread the way a gardener talks about weather: as something she pays attention to, not something she is proud of.",
    ),
    heading("What the queue taught me"),
    paragraph(
      "By a quarter to seven there is a queue. It is never long, six or seven people, but it is always there, and it is always friendly. I stood in it three times. The first time I was annoyed at the wait. The second time I noticed that nobody was looking at a phone. The third time I noticed that Mira knew every name.",
    ),
    paragraph(
      "She does not run a loyalty card or an email list. She remembers that the man in the green coat likes his sourdough well done, and that the two sisters at the end of the street take a seeded loaf on Thursdays for their mother. That memory is not a feature. It is what happens when you serve the same two hundred people for a decade and you care about getting it right for each of them.",
    ),
    paragraph(
      "I started to think of the queue as the bakery's real product. The bread is excellent, but plenty of places make excellent bread. What Mira sells is a small, dependable part of someone's morning. You can only build that by being the same on a wet Tuesday as on a sunny Saturday.",
    ),
    heading("The morning I tried to help"),
    paragraph(
      "On my second visit I offered a suggestion. I had seen the queue and the empty shelves at half past eleven, and I did what people like me always do: I proposed that she bake more. Double the batch, I said. Sell out at one instead of noon. It seemed so obvious that I was a little proud of it.",
    ),
    paragraph(
      "Mira listened kindly and then explained, without any edge, that a bigger batch means an earlier start, and an earlier start means a tired baker by Thursday, and a tired baker makes a worse loaf. She could sell more bread. She could not sell more of the bread she wanted to make. The shop was exactly as big as the care she could give it, and she knew precisely where that line sat.",
    ),
    paragraph(
      "I have thought about that answer more than I have thought about most advice I have been given. Growth is usually described as the goal. Here it was a trade, and she had looked at the price and said no thank you.",
    ),
    heading("Doing less on purpose"),
    paragraph(
      "The most interesting thing about the shop is what it does not do. Over tea one afternoon, Mira listed some of the things she has said no to over the years:",
    ),
    bullets([
      "Delivery, because a loaf is best eaten the hour it is made.",
      "A coffee machine, because it would have turned a bakery into a cafe.",
      "Cakes, for the reason I mentioned above.",
      "A second shop across the river, because she would have had to be in two places at once.",
      "A website with an order form, because the queue already works.",
    ]),
    paragraph(
      "Each of those was a reasonable idea. Some of them would probably have made money. But every yes would have made the mornings more complicated, and the mornings are the whole business. Saying no was not a lack of ambition. It was a decision about what to protect.",
    ),
    heading("What to take from a bakery"),
    paragraph(
      "I do not want to overdo the lesson. A bakery is not a blog, and a loaf is not an essay. But I keep coming back to three small ideas, and I think they travel well.",
    ),
    paragraph(
      "First, choose one thing and make it the best thing you make. Not the only thing forever, but the thing that everything else has to earn a place next to. Second, treat the routine as the craft. The days that feel ordinary are the ones that build the skill. Third, say no early and kindly, so that your yes means something when it comes.",
    ),
    paragraph(
      "If you write, that might look like a regular day for your work, one subject you are known for, and a few ideas you leave alone. If you make something else, you will know what it looks like for you. The details change. The shape does not: a small promise, kept every day, for long enough that people start to plan their mornings around it.",
    ),
    paragraph(
      "On my last visit I bought a tin loaf and ate half of it on the way home, which Mira says is the correct way to test it. It was warm, a little salty and exactly the same as the first one. I think that is the best compliment I can pay it.",
    ),
  );

const walk = (pictures: readonly string[]) => {
  const picture = (index: number): Block[] => {
    const item = WALK_PICTURES[index];
    return [
      {
        type: "image",
        attrs: { src: `/media/${pictures[index]}`, alt: item?.alt ?? "", width: 1200, height: 800 },
      },
      caption(item?.caption ?? ""),
    ];
  };
  return doc(
    paragraph(
      "It started to rain ten minutes after I left the house, which is the best time to find out whether you really wanted to go for a walk. I did. I pulled my hood up and kept going.",
    ),
    ...picture(0),
    paragraph(
      "The lane out of town is quiet on a weekday. The hills were the colour of wet moss and the air smelled of cut grass and stone. Rain makes everything slower and closer. You hear each drop on the leaves.",
    ),
    ...picture(1),
    paragraph(
      "Halfway along, the path runs flat for a while and the puddles begin. I am not proud of how long I spent looking at them. Each one held a small, upside-down piece of sky.",
    ),
    ...picture(2),
    paragraph(
      "At the bottom of the hill there is a small stone bridge. The stream under it was louder than I expected. I stood on the bridge for a few minutes and did nothing at all, which is harder than it sounds.",
    ),
    ...picture(3),
    paragraph(
      "By the time I turned for home the light was going. The first window I saw was lit yellow, and for no good reason it made me very happy. I walked the rest of the way a little faster, thinking about tea.",
    ),
    paragraph(
      "Posts with pictures look different from posts with only words. Try this one in both themes, and open a picture to see how it sits in the column.",
    ),
  );
};

const issue = () =>
  doc(
    paragraph(
      "Hello, and welcome to the first issue. Each week I pick three things I enjoyed and think you might too. They are small, and they are all on this site, so you can read them in the time it takes a kettle to boil.",
    ),
    heading("1. A long read for a slow evening"),
    paragraph(
      "If you only read one thing this week, make it ",
      link("what a small bakery teaches about doing one thing well", `/${SLUGS.essay}`),
      ". It is about bread, but it is really about attention, and about what it means to say no.",
    ),
    heading("2. A short walk in the rain"),
    paragraph(
      "For a break from screens, ",
      link("take the walk with me", `/${SLUGS.walk}`),
      ". There are four pictures and not many words. It takes about three minutes and it is nicer than it sounds.",
    ),
    heading("3. A good place to start"),
    paragraph(
      "If you have just arrived, the ",
      link("welcome note", `/${SLUGS.welcome}`),
      " explains what you are looking at and how to make the site your own.",
    ),
    paragraph("That is all for this week. Thank you for reading. See you next time."),
    paragraph("The writer"),
  );

const about = () =>
  doc(
    paragraph(
      "Hello. I am Juno, a made-up writer who lives in the made-up town of Wren Hollow. I write about everyday things done well: bread, walks, small routines and the quiet crafts that hold a day together.",
    ),
    paragraph(
      "This site is a home for those essays and notes. Some are long, some are a few lines, and once in a while I send a short issue with three things worth your time. You can read everything here for free, and you can get new posts by email.",
    ),
    heading("A note for you"),
    paragraph(
      "This is a sample page. Juno is not real, and neither is anything she says. Replace this page with a few honest lines about you and what your site is for. You can edit it from Posts in your dashboard, where pages sit next to posts.",
    ),
  );

/** In the order they are made. The first is the newest on the home page. */
export const SAMPLE_ITEMS: readonly SampleItem[] = [
  {
    kind: "post",
    slug: SLUGS.welcome,
    title: "Welcome to your new site",
    subtitle: "These are sample posts. Here is how to remove them.",
    category: "Notes",
    tags: [],
    daysAgo: 0,
    hour: 8,
    cover: null,
    content: welcome,
  },
  {
    kind: "post",
    slug: SLUGS.issue,
    title: "Issue 1: three things worth your time this week",
    subtitle: "A short issue, with a long read, a short walk and a good place to start.",
    category: "Notes",
    tags: ["newsletter"],
    daysAgo: 3,
    hour: 7,
    cover: null,
    content: issue,
  },
  {
    kind: "post",
    slug: SLUGS.walk,
    title: "A walk in the rain",
    subtitle: "Four pictures from a short, wet, very good walk.",
    category: "Essays",
    tags: ["walking"],
    daysAgo: 7,
    hour: 17,
    cover: 0,
    content: walk,
  },
  {
    kind: "post",
    slug: SLUGS.essay,
    title: "What a small bakery teaches about doing one thing well",
    subtitle: "In a made-up town, one baker and one loaf say a lot about focus.",
    category: "Essays",
    tags: ["craft", "food"],
    daysAgo: 12,
    hour: 9,
    cover: null,
    content: essay,
  },
  {
    kind: "page",
    slug: SLUGS.about,
    title: "About",
    subtitle: "Who writes here, and what this site is for.",
    category: null,
    tags: [],
    daysAgo: 14,
    hour: 10,
    cover: null,
    content: about,
  },
];
