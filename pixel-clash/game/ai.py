import random


class AIController:
    def __init__(self, fighter, difficulty="NORMAL"):
        self.fighter = fighter
        self.difficulty = difficulty
        self.state = "approach"
        self.decision_timer = 0.0
        self.attack_choice = 0

    def update(self, dt, player):
        fighter = self.fighter
        if fighter.dead or fighter.hit_timer > 0 or fighter.attack:
            return
        distance = abs(player.rect.centerx - fighter.rect.centerx)
        toward = -1 if player.rect.centerx < fighter.rect.centerx else 1
        fighter.facing = toward
        fighter.blocking = False
        reaction = {"EASY": 0.62, "NORMAL": 0.40, "HARD": 0.23}[self.difficulty]
        block_chance = {"EASY": 0.05, "NORMAL": 0.18, "HARD": 0.32}[self.difficulty]
        self.decision_timer -= dt
        if self.decision_timer <= 0:
            self.decision_timer = reaction
            if distance > 100:
                self.state = "approach"
            elif distance < 38:
                if player.attack and random.random() < block_chance:
                    self.state = "block"
                elif fighter.health < 30 and random.random() < 0.3:
                    self.state = "retreat"
                else:
                    self.state = "attack"
            else:
                options = ["approach", "attack", "block"]
                self.state = random.choice(options)

        if self.state == "approach":
            fighter.vx = toward * fighter.move_speed * 0.72
        elif self.state == "retreat":
            fighter.vx = -toward * fighter.move_speed * 0.6
        elif self.state == "block":
            fighter.blocking = True
            fighter.vx = 0
        elif self.state == "attack":
            fighter.vx = 0
            choices = ["light_punch", "light_kick", "heavy_punch"]
            if self.difficulty != "EASY" and distance < 45:
                choices.extend(["sweep", "heavy_kick"])
            if self.difficulty == "HARD" and fighter.special_cooldown <= 0:
                choices.append("special")
            if self.difficulty == "HARD" and fighter.ultimate_energy >= 100 and fighter.ultimate_cooldown <= 0:
                choices.append("ultimate")
            fighter.start_attack(random.choice(choices))
