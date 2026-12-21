CREATE TABLE families_new (
  owner TEXT PRIMARY KEY NOT NULL,
  share TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  bio TEXT NOT NULL DEFAULT '',
  code TEXT UNIQUE NOT NULL CHECK (
    (
      (length(code) = 7 AND substr(code, 4, 1) = '-' AND length(replace(code, '-', '')) = 6)
      OR (length(code) = 9 AND substr(code, 5, 1) = '-' AND length(replace(code, '-', '')) = 8)
    )
    AND replace(code, '-', '') NOT GLOB '*[^ABCDEFGHJKMNPQRSTUVWXYZ23456789]*'
  )
);
INSERT INTO families_new(owner,share,name,bio,code)
SELECT owner,share,name,bio,code FROM families;

CREATE TABLE contributions_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner TEXT NOT NULL REFERENCES families_new(owner) ON DELETE CASCADE,
  author TEXT NOT NULL,
  relation TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  song TEXT NOT NULL,
  artist TEXT NOT NULL,
  year TEXT NOT NULL,
  memory TEXT NOT NULL,
  url TEXT NOT NULL,
  photo TEXT NOT NULL DEFAULT '',
  audio TEXT NOT NULL DEFAULT '',
  created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO contributions_new(id,owner,author,relation,title,song,artist,year,memory,url,photo,audio,created)
SELECT id,owner,author,relation,title,song,artist,year,memory,url,photo,audio,created FROM contributions;
DELETE FROM sqlite_sequence WHERE name = 'contributions_new';
INSERT INTO sqlite_sequence(name,seq)
SELECT 'contributions_new',seq FROM sqlite_sequence WHERE name = 'contributions';

CREATE TABLE playlist_new (
  id TEXT PRIMARY KEY NOT NULL,
  owner TEXT NOT NULL REFERENCES families_new(owner) ON DELETE CASCADE,
  title TEXT NOT NULL,
  artist TEXT NOT NULL,
  video TEXT NOT NULL,
  context TEXT NOT NULL,
  created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(owner, video)
);
INSERT INTO playlist_new(id,owner,title,artist,video,context,created)
SELECT id,owner,title,artist,video,context,created FROM playlist;

CREATE TABLE reports_new (
  id TEXT PRIMARY KEY NOT NULL,
  owner TEXT NOT NULL REFERENCES families_new(owner) ON DELETE CASCADE,
  content TEXT NOT NULL,
  created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO reports_new(id,owner,content,created)
SELECT id,owner,content,created FROM reports;

DROP TABLE contributions;
DROP TABLE playlist;
DROP TABLE reports;
DROP TABLE families;

ALTER TABLE families_new RENAME TO families;
ALTER TABLE contributions_new RENAME TO contributions;
ALTER TABLE playlist_new RENAME TO playlist;
ALTER TABLE reports_new RENAME TO reports;
CREATE INDEX contributions_owner ON contributions(owner);
CREATE INDEX reports_owner ON reports(owner);
