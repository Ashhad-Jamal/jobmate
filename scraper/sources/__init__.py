"""Job sources. Each module has NAME and fetch(session) -> list of job dicts.

To add a source: create a module here and add it to SOURCES.
Earlier entries win when the same job appears in two sources.
"""

from . import himalayas, jobicy

SOURCES = [himalayas, jobicy]
