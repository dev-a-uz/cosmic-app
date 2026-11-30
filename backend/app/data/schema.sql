-- Schema of astro.sqlite. Written by the data pipeline, read by the API.
-- This file is the single definition: the pipeline (data-pipeline/pipeline/database.py) loads it
-- from here, and the API's repository (app/data/repository.py) reads the same tables.

CREATE TABLE objects (
    id                       TEXT PRIMARY KEY,
    kind                     TEXT NOT NULL CHECK (kind IN ('star','planet','dwarf_planet','moon','exoplanet')),
    name                     TEXT NOT NULL,
    ra_deg                   REAL,      -- ICRS, J2000 (HYG) ; NULL = unknown
    dec_deg                  REAL,
    parallax_mas             REAL,      -- the parallax the distance came from (NULL if none)
    parallax_err_mas         REAL,
    distance_pc              REAL,      -- from the Sun; NULL = unknown, never 0 (except the Sun)
    distance_err_pc          REAL,
    distance_source          TEXT,      -- gaia_dr4 | hipparcos_2007 | hyg | exoplanet_archive | NULL
    distance_low_confidence  INTEGER NOT NULL DEFAULT 0,
    x_pc REAL, y_pc REAL, z_pc REAL,    -- heliocentric, ICRS axes (NULL for Solar System bodies:
                                        -- their positions depend on the date, see /solar-system)
    mass_value REAL, mass_unit TEXT,
    radius_value REAL, radius_unit TEXT,
    temperature_k REAL,
    spectral_type TEXT,
    apparent_mag REAL, absolute_mag REAL, color_bv REAL,
    host_id TEXT REFERENCES objects(id),
    extra   TEXT NOT NULL DEFAULT '{}',  -- JSON; an absent key means unknown
    sources TEXT NOT NULL DEFAULT '{}'   -- JSON: field -> where it came from
);
CREATE INDEX objects_kind ON objects(kind);
CREATE INDEX objects_host ON objects(host_id);

CREATE TABLE aliases (
    object_id TEXT NOT NULL REFERENCES objects(id),
    alias     TEXT NOT NULL,
    PRIMARY KEY (object_id, alias)
);
CREATE INDEX aliases_alias ON aliases(alias COLLATE NOCASE);

-- Word index: fast prefix search ("betel*"). remove_diacritics lets "Gacrux" match "Gácrux".
CREATE VIRTUAL TABLE name_search USING fts5(
    object_id UNINDEXED,
    alias,
    tokenize = 'unicode61 remove_diacritics 2'
);

-- Trigram index: every 3-letter piece of every name ("bet", "ete", "tel", ...). A misspelt query
-- still shares most of its trigrams with the right name, which is how typos are found.
-- Needs SQLite >= 3.34 (spec review item C1).
CREATE VIRTUAL TABLE name_trigram USING fts5(
    object_id UNINDEXED,
    alias,
    tokenize = 'trigram'
);

-- Cache for SIMBAD / Horizons responses, with a time-to-live.
CREATE TABLE api_cache (
    key        TEXT PRIMARY KEY,
    value      TEXT NOT NULL,
    fetched_at REAL NOT NULL,   -- Unix time
    expires_at REAL NOT NULL
);

CREATE TABLE build_info (key TEXT PRIMARY KEY, value TEXT NOT NULL);
