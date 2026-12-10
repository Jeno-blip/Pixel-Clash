import json
import os
from copy import deepcopy


DEFAULT_SAVE = {
    "level": 1,
    "xp": 0,
    "unlocked_worlds": 1,
    "completed_stages": [],
    "unlocked_abilities": ["dash"],
    "settings": {
        "master_volume": 70,
        "difficulty": "NORMAL",
    },
}


class SaveSystem:
    def __init__(self, path=None):
        base = os.environ.get("LOCALAPPDATA") or os.path.expanduser("~")
        self.path = path or os.path.join(base, "PixelClash", "save.json")

    def load(self):
        try:
            with open(self.path, "r", encoding="utf-8") as handle:
                data = json.load(handle)
            result = deepcopy(DEFAULT_SAVE)
            result.update(data)
            result["settings"] = {**DEFAULT_SAVE["settings"], **data.get("settings", {})}
            return result
        except (OSError, json.JSONDecodeError, TypeError):
            return deepcopy(DEFAULT_SAVE)

    def save(self, data):
        directory = os.path.dirname(self.path)
        if directory:
            os.makedirs(directory, exist_ok=True)
        temp = self.path + ".tmp"
        with open(temp, "w", encoding="utf-8") as handle:
            json.dump(data, handle, indent=2)
        os.replace(temp, self.path)
