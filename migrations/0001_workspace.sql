CREATE TABLE families (
  owner TEXT PRIMARY KEY NOT NULL,
  share TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  bio TEXT NOT NULL DEFAULT '',
  code TEXT UNIQUE NOT NULL CHECK (
    length(code) = 9 AND substr(code, 5, 1) = '-' AND length(replace(code, '-', '')) = 8
    AND replace(code, '-', '') NOT GLOB '*[^ABCDEFGHJKMNPQRSTUVWXYZ23456789]*'
  )
);

CREATE TABLE contributions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner TEXT NOT NULL REFERENCES families(owner) ON DELETE CASCADE,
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
CREATE INDEX contributions_owner ON contributions(owner);

CREATE TABLE playlist (
  id TEXT PRIMARY KEY NOT NULL,
  owner TEXT NOT NULL REFERENCES families(owner) ON DELETE CASCADE,
  title TEXT NOT NULL,
  artist TEXT NOT NULL,
  video TEXT NOT NULL,
  context TEXT NOT NULL,
  created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(owner, video)
);

CREATE TABLE reports (
  id TEXT PRIMARY KEY NOT NULL,
  owner TEXT NOT NULL REFERENCES families(owner) ON DELETE CASCADE,
  content TEXT NOT NULL,
  created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX reports_owner ON reports(owner);

CREATE TABLE demo_playlist (
  position INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  artist TEXT NOT NULL,
  video TEXT NOT NULL,
  context TEXT NOT NULL
);

INSERT INTO demo_playlist(position,title,artist,video,context) VALUES
  (1,'La Verginella','Família Paganini (folclore italiano)','StV1lcgQbNw','Uma das músicas prediletas da Dona Graciosa.'),
  (2,'Quel Massolin de Fiori','Gil de Roca Sales (Coral Massolin de Fiori, 1996)','cMqKXKsnp5I','Enviada pela família entre as favoritas da Dona Graciosa.'),
  (3,'Merica, Merica','Gil de Roca Sales (Coral Massolin de Fiori, 1996)','GXENyrFouEI','Clássico italiano enviado pela família da Dona Graciosa.'),
  (4,'Pombinha Branca (Vola Colomba)','Chitãozinho & Xororó, Zezé Di Camargo & Luciano (Clássicos Sertanejos, 1996)','A485V75OLLA','Versão de 1996 enviada pela família da Dona Graciosa.'),
  (5,'Asa Branca','Luiz Gonzaga','zIy3EwyBBI0','Clássico do repertório brasileiro para cantarolar junto.'),
  (6,'Trem das Onze','Adoniran Barbosa','ceBdGz3eTFg','Samba querido em reuniões de família.');
