import os
import tempfile
from game.save_system import SaveSystem


def test_save_round_trip():
    fd, path = tempfile.mkstemp()
    os.close(fd)
    system = SaveSystem(path)
    data = system.load()
    data["level"] = 3
    system.save(data)
    assert system.load()["level"] == 3


def test_corrupt_save_returns_defaults():
    fd, path = tempfile.mkstemp()
    os.close(fd)
    with open(path, "w", encoding="utf-8") as handle:
        handle.write("{bad")
    assert SaveSystem(path).load()["level"] == 1
