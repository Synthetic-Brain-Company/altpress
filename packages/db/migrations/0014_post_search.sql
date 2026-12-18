-- Site search (D-048). One row for each live post: its title, its plain text and its tags.
-- `post_id` is stored but not searched. The table is a copy made from posts, so it can be rebuilt.
CREATE VIRTUAL TABLE `post_search` USING fts5(
	`post_id` UNINDEXED,
	`title`,
	`body`,
	`tags`,
	tokenize = 'porter unicode61 remove_diacritics 2'
);
