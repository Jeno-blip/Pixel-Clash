import os

import pygame

from .ai import AIController
from .combat import ATTACKS, Fighter
from .player import Player, ROSTER
from .save_system import SaveSystem
from .world import draw_background
from ui.hud import draw_hud


WIDTH, HEIGHT = 480, 270
SCALE = 2
SKILL_ROWS = [
    ("light_punch", "J", "Quick straight punch", "6", "5", "0.39s"),
    ("fast_punch", "Rapid J", "Fast, low-damage follow-up", "4", "4", "0.28s"),
    ("heavy_punch", "K", "Heavy punch with strong knockback", "12", "10", "0.62s"),
    ("light_kick", "L", "Quick mid-range kick", "9", "8", "0.46s"),
    ("heavy_kick", "Shift+L", "Long, powerful kick", "15", "13", "0.70s"),
    ("sweep", "S+L", "Low sweep attack", "13", "12", "0.70s"),
    ("jump_attack", "W, then L", "Strike while airborne", "11", "8", "0.45s"),
    ("crouch_attack", "S+J", "Low close-range punch", "8", "6", "0.38s"),
    ("dash_attack", "Shift+J", "Dash forward into a punch", "10", "9", "0.50s"),
    ("special", "U", "Fighter's signature special", "20", "28", "3s"),
    ("ultimate", "I", "High-impact ultimate strike", "32", "25+100 energy", "8s"),
]


class Game:
    def __init__(self):
        os.environ.setdefault("SDL_VIDEO_WINDOW_POS", "100,100")
        pygame.init()
        pygame.font.init()
        pygame.display.set_caption("PIXEL CLASH: ADVENTURE ARENA")
        self.screen = pygame.display.set_mode((WIDTH * SCALE, HEIGHT * SCALE))
        self.canvas = pygame.Surface((WIDTH, HEIGHT))
        self.clock = pygame.time.Clock()
        self.running = True
        self.mode = "menu"
        self.menu_items = [
            "ADVENTURE MODE", "SOLO VS AI", "CHARACTER SELECT",
            "CONTROLS & SKILLS", "SETTINGS", "EXIT",
        ]
        self.menu_index = 0
        self.difficulties = ["EASY", "NORMAL", "HARD"]
        self.save_system = SaveSystem()
        self.save = self.save_system.load()
        difficulty = self.save.get("settings", {}).get("difficulty", "NORMAL")
        self.difficulty_index = self.difficulties.index(difficulty) if difficulty in self.difficulties else 1
        self.font = pygame.font.Font(None, 16)
        self.small_font = pygame.font.Font(None, 13)
        self.large_font = pygame.font.Font(None, 30)
        self.time = 0.0
        self.world_index = 0
        self.result_timer = 0.0
        self.round_timer = 99.0
        self.selected_fighter = 0
        self.controls_selection = 0
        self.skill_selection = 0
        self.controls_page = "controls"
        self.binding_action = None
        self.return_mode = "menu"
        self.previous_punch_time = -1.0
        self.smooth_player_health = 100.0
        self.smooth_enemy_health = 100.0
        self.effects = []
        self.shake_timer = 0.0
        self.announcement = ""
        self.announcement_timer = 0.0
        self.player = Player()
        self.enemy = None
        self.ai = None
        self.preview = Fighter(350, 160, color=ROSTER[0]["color"], accent=ROSTER[0]["accent"])
        self.setup_arena()

    def setup_arena(self, enemy_type="Forest Bandit"):
        self.player = Player(70, HEIGHT - 34 - 50, self.selected_fighter)
        saved_controls = self.save.get("settings", {}).get("controls", {})
        for action, key in saved_controls.items():
            if action in self.player.controls and isinstance(key, int):
                self.player.controls[action] = key
        self.enemy = Fighter(
            WIDTH - 100, HEIGHT - 34 - 50, color=(222, 82, 88), ai=True,
            name=enemy_type, accent=(250, 190, 90),
        )
        self.ai = AIController(self.enemy, self.difficulties[self.difficulty_index])
        self.result_timer = 0.0
        self.round_timer = 99.0
        self.smooth_player_health = self.player.health
        self.smooth_enemy_health = self.enemy.health
        self.effects.clear()
        self.announcement = "FIGHT!"
        self.announcement_timer = 1.0

    def run(self):
        while self.running:
            dt = min(self.clock.tick(60) / 1000.0, 0.033)
            self.time += dt
            self.events()
            self.update(dt)
            self.draw()
            pygame.display.flip()
        pygame.quit()

    def events(self):
        for event in pygame.event.get():
            if event.type == pygame.QUIT:
                self.running = False
            if event.type == pygame.KEYDOWN:
                if self.binding_action and self.mode == "controls":
                    self.player.controls[self.binding_action] = event.key
                    self.save.setdefault("settings", {})["controls"] = dict(self.player.controls)
                    self.save_system.save(self.save)
                    self.binding_action = None
                    continue
                if event.key == pygame.K_ESCAPE:
                    if self.mode in ("arena", "adventure"):
                        self.return_mode = self.mode
                        self.mode = "pause"
                    elif self.mode == "pause":
                        self.mode = self.return_mode
                    elif self.mode in ("settings", "character", "controls"):
                        self.mode = "menu" if self.return_mode == "menu" else self.return_mode
                    continue
                if self.mode == "menu":
                    if event.key in (pygame.K_UP, pygame.K_w):
                        self.menu_index = (self.menu_index - 1) % len(self.menu_items)
                    elif event.key in (pygame.K_DOWN, pygame.K_s):
                        self.menu_index = (self.menu_index + 1) % len(self.menu_items)
                    elif event.key in (pygame.K_RETURN, pygame.K_SPACE):
                        self.activate_menu()
                elif self.mode == "pause":
                    if event.key == pygame.K_r:
                        self.setup_arena()
                        self.mode = self.return_mode
                    elif event.key == pygame.K_m:
                        self.mode = "menu"
                elif self.mode in ("arena", "adventure"):
                    if event.key == pygame.K_TAB:
                        self.return_mode = self.mode
                        self.controls_page = "controls"
                        self.mode = "controls"
                    elif event.key == pygame.K_c:
                        self.return_mode = self.mode
                        self.controls_page = "skills"
                        self.skill_selection = 0
                        self.mode = "controls"
                    elif event.key == pygame.K_r:
                        self.setup_arena()
                    elif event.key == self.player.controls["light_punch"]:
                        if self.player.dash_timer > 0:
                            self.player.start_attack("dash_attack")
                        elif self.player.crouching:
                            self.player.start_attack("crouch_attack")
                        else:
                            elapsed = self.time - self.previous_punch_time
                            kind = "fast_punch" if 0.2 < elapsed < 0.65 else "light_punch"
                            if self.player.start_attack(kind):
                                self.previous_punch_time = self.time
                    elif event.key == self.player.controls["heavy_punch"]:
                        self.player.start_attack("heavy_punch")
                    elif event.key == self.player.controls["kick"]:
                        if not self.player.on_ground:
                            self.player.start_attack("jump_attack")
                        elif self.player.crouching:
                            self.player.start_attack("sweep")
                        elif event.mod & pygame.KMOD_SHIFT:
                            self.player.start_attack("heavy_kick")
                        else:
                            self.player.start_attack("light_kick")
                    elif event.key == self.player.controls["special"]:
                        self.player.start_attack("special")
                    elif event.key == self.player.controls["ultimate"]:
                        self.player.start_attack("ultimate")
                    elif event.key == self.player.controls["jump"] and self.player.on_ground:
                        self.player.vy = -215
                        self.player.on_ground = False
                    elif event.key == self.player.controls["dash"] and self.player.dash_timer <= 0:
                        self.player.dash_timer = 0.18
                        self.player.vx = self.player.move_speed * 2.4 * self.player.facing
                elif self.mode == "controls":
                    if event.key == pygame.K_TAB:
                        self.controls_page = "skills" if self.controls_page == "controls" else "controls"
                    elif event.key == pygame.K_c:
                        self.controls_page = "skills" if self.controls_page == "controls" else "controls"
                    elif self.controls_page == "controls":
                        if event.key == pygame.K_UP:
                            self.controls_selection = (self.controls_selection - 1) % len(self.player.controls)
                        elif event.key == pygame.K_DOWN:
                            self.controls_selection = (self.controls_selection + 1) % len(self.player.controls)
                        elif event.key == pygame.K_RETURN:
                            self.binding_action = list(self.player.controls)[self.controls_selection]
                    else:
                        if event.key == pygame.K_UP:
                            self.skill_selection = (self.skill_selection - 1) % len(SKILL_ROWS)
                        elif event.key == pygame.K_DOWN:
                            self.skill_selection = (self.skill_selection + 1) % len(SKILL_ROWS)
                elif self.mode == "character":
                    if event.key in (pygame.K_LEFT, pygame.K_a):
                        self.selected_fighter = (self.selected_fighter - 1) % len(ROSTER)
                    elif event.key in (pygame.K_RIGHT, pygame.K_d):
                        self.selected_fighter = (self.selected_fighter + 1) % len(ROSTER)
                    elif event.key in (pygame.K_RETURN, pygame.K_SPACE):
                        self.setup_arena()
                        self.mode = "arena"
                elif self.mode == "settings":
                    if event.key in (pygame.K_LEFT, pygame.K_RIGHT):
                        step = -1 if event.key == pygame.K_LEFT else 1
                        self.difficulty_index = (self.difficulty_index + step) % len(self.difficulties)
                        self.save["settings"]["difficulty"] = self.difficulties[self.difficulty_index]
                        self.save_system.save(self.save)
                        if self.ai:
                            self.ai.difficulty = self.difficulties[self.difficulty_index]

            if event.type == pygame.MOUSEMOTION and self.mode == "menu":
                mx, my = event.pos[0] // SCALE, event.pos[1] // SCALE
                for i in range(len(self.menu_items)):
                    y = 81 + i * 26
                    if pygame.Rect(128, y - 3, 224, 21).collidepoint(mx, my):
                        self.menu_index = i
            if event.type == pygame.MOUSEBUTTONDOWN and self.mode == "menu":
                mx, my = event.pos[0] // SCALE, event.pos[1] // SCALE
                for i in range(len(self.menu_items)):
                    y = 81 + i * 26
                    if pygame.Rect(128, y - 3, 224, 21).collidepoint(mx, my):
                        self.menu_index = i
                        self.activate_menu()

    def activate_menu(self):
        choice = self.menu_items[self.menu_index]
        if choice == "SOLO VS AI":
            self.setup_arena()
            self.mode = "arena"
        elif choice == "ADVENTURE MODE":
            self.world_index = min(max(0, self.save.get("unlocked_worlds", 1) - 1), 3)
            self.setup_arena("Forest Guardian")
            self.mode = "adventure"
        elif choice == "CHARACTER SELECT":
            self.return_mode = "menu"
            self.mode = "character"
        elif choice == "CONTROLS & SKILLS":
            self.return_mode = "menu"
            self.mode = "controls"
        elif choice == "SETTINGS":
            self.return_mode = "menu"
            self.mode = "settings"
        elif choice == "EXIT":
            self.running = False

    def update(self, dt):
        self.announcement_timer = max(0.0, self.announcement_timer - dt)
        self.shake_timer = max(0.0, self.shake_timer - dt)
        self.effects = [effect for effect in self.effects if effect["life"] > 0]
        for effect in self.effects:
            effect["life"] -= dt
            effect["x"] += effect["vx"] * dt
            effect["y"] += effect["vy"] * dt
            effect["vy"] += 45 * dt
        if self.mode == "controls":
            if not self.preview.attack and self.preview.attack_cooldown <= 0:
                kind = SKILL_ROWS[self.skill_selection][0]
                if kind == "ultimate":
                    self.preview.ultimate_energy = 100
                if self.preview.start_attack(kind):
                    fighter = ROSTER[self.selected_fighter]
                    self.preview.color = fighter["color"]
                    self.preview.accent = fighter["accent"]
            self.preview.update(dt, pygame.Rect(0, 0, WIDTH, HEIGHT))
        if self.mode not in ("arena", "adventure"):
            return
        keys = pygame.key.get_pressed()
        self.player.handle(keys, dt)
        if not (keys[self.player.controls["left"]] or keys[self.player.controls["right"]]):
            self.player.facing = 1 if self.enemy.rect.centerx >= self.player.rect.centerx else -1
        self.ai.update(dt, self.player)
        world = pygame.Rect(0, 0, WIDTH, HEIGHT)
        self.player.update(dt, world)
        self.enemy.update(dt, world)
        old_health = self.enemy.health
        if self.player.apply_attack(self.enemy):
            self.spawn_hit_effect(self.enemy, old_health - self.enemy.health)
        old_health = self.player.health
        if self.enemy.apply_attack(self.player):
            self.spawn_hit_effect(self.player, old_health - self.player.health)
        self.smooth_player_health += (self.player.health - self.smooth_player_health) * min(1, dt * 8)
        self.smooth_enemy_health += (self.enemy.health - self.smooth_enemy_health) * min(1, dt * 8)
        self.round_timer = max(0, self.round_timer - dt)
        if self.round_timer == 0:
            if self.player.health > self.enemy.health:
                self.enemy.health = 0
            else:
                self.player.health = 0
        if self.player.dead or self.enemy.dead:
            self.result_timer += dt
            if self.result_timer < 0.1:
                self.announcement = "KNOCKOUT!"
                self.announcement_timer = 1.8
                self.player.victorious = self.enemy.dead
            elif self.enemy.dead and self.result_timer < 0.8:
                self.announcement = "YOU WIN!"
                self.announcement_timer = 0.7
            elif self.player.dead and self.result_timer < 0.8:
                self.announcement = "GAME OVER!"
                self.announcement_timer = 0.7
            if self.result_timer > 2.2:
                if self.enemy.dead:
                    self.save["xp"] += 50
                    self.save["level"] = 1 + self.save["xp"] // 200
                    if self.mode == "adventure":
                        self.save["completed_stages"] = list(set(self.save.get("completed_stages", []) + [self.world_index]))
                        self.save["unlocked_worlds"] = min(4, max(self.save.get("unlocked_worlds", 1), self.world_index + 2))
                    self.save_system.save(self.save)
                self.setup_arena("Forest Guardian" if self.mode == "adventure" else "Forest Bandit")

    def spawn_hit_effect(self, target, damage):
        self.shake_timer = 0.10
        self.effects.append({
            "x": target.rect.centerx,
            "y": target.rect.top - 4,
            "vx": 0,
            "vy": -25,
            "life": 0.55,
            "damage": damage,
        })
        for _ in range(7):
            self.effects.append({
                "x": target.rect.centerx,
                "y": target.rect.centery,
                "vx": (pygame.time.get_ticks() % 3 - 1) * 55 + (len(self.effects) - 3) * 5,
                "vy": -25 - (len(self.effects) % 4) * 9,
                "life": 0.25,
                "damage": 0,
            })

    def draw(self):
        draw_background(self.canvas, self.world_index, self.time)
        if self.mode == "menu":
            self.draw_menu()
        elif self.mode in ("arena", "adventure", "pause"):
            self.player.draw(self.canvas)
            self.enemy.draw(self.canvas)
            combo = max(self.player.combo_hits, self.enemy.combo_hits)
            draw_hud(
                self.canvas, self.player, self.enemy, self.font,
                name_left=self.player.name, name_right=self.enemy.name,
                timer=self.round_timer, combo=combo, energy=self.player.stamina,
                ultimate=self.player.ultimate_energy,
                active_skill=self.player.special_name.upper() if self.player.attack == "special" else self.player.attack.replace("_", " ").upper() if self.player.attack else "",
                smooth_left=self.smooth_player_health, smooth_right=self.smooth_enemy_health,
            )
            for effect in self.effects:
                if effect["damage"]:
                    damage = self.small_font.render(str(effect["damage"]), True, (255, 236, 160))
                    self.canvas.blit(damage, (int(effect["x"]), int(effect["y"])))
                else:
                    pygame.draw.rect(self.canvas, (255, 227, 125), (int(effect["x"]), int(effect["y"]), 3, 3))
            if self.announcement_timer > 0:
                self.draw_center(self.announcement)
            if self.mode == "pause":
                self.draw_pause()
        elif self.mode == "character":
            self.draw_character_select()
        elif self.mode == "controls":
            self.draw_controls()
        elif self.mode == "settings":
            self.draw_settings()
        frame = self.canvas
        if self.shake_timer > 0 and self.mode in ("arena", "adventure"):
            frame = self.canvas.copy()
            self.canvas.fill((20, 20, 28))
            self.canvas.blit(frame, (1 if int(self.time * 80) % 2 else -1, 0))
            frame = self.canvas
        pygame.transform.scale(frame, self.screen.get_size(), self.screen)

    def draw_menu(self):
        self.draw_panel(38, 29, 404, 224)
        title = self.large_font.render("PIXEL CLASH", True, (255, 220, 100))
        subtitle = self.font.render("ADVENTURE ARENA", True, (220, 220, 210))
        self.canvas.blit(title, (WIDTH // 2 - title.get_width() // 2, 34))
        self.canvas.blit(subtitle, (WIDTH // 2 - subtitle.get_width() // 2, 59))
        for i, item in enumerate(self.menu_items):
            y = 81 + i * 26
            selected = i == self.menu_index
            color = (255, 238, 130) if selected else (210, 210, 210)
            if selected:
                self.draw_panel(132, y - 4, 216, 21, (46, 60, 84))
                pygame.draw.polygon(self.canvas, color, [(139, y + 6), (145, y + 1), (145, y + 11)])
            text = self.font.render(item, True, color)
            self.canvas.blit(text, (WIDTH // 2 - text.get_width() // 2, y))
        footer = self.small_font.render("W/S or arrows: choose  |  Enter: select", True, (150, 170, 180))
        self.canvas.blit(footer, (WIDTH // 2 - footer.get_width() // 2, 246))

    def draw_pause(self):
        overlay = pygame.Surface((WIDTH, HEIGHT), pygame.SRCALPHA)
        overlay.fill((10, 12, 25, 190))
        self.canvas.blit(overlay, (0, 0))
        self.draw_center("PAUSED")
        text = self.font.render("R restart  |  M menu  |  ESC resume", True, (220, 220, 220))
        self.canvas.blit(text, (WIDTH // 2 - text.get_width() // 2, 145))

    def draw_character_select(self):
        self.draw_panel(28, 28, 424, 220)
        fighter = ROSTER[self.selected_fighter]
        self.canvas.blit(self.large_font.render("CHOOSE YOUR FIGHTER", True, (255, 220, 100)), (120, 39))
        preview = Fighter(78, 118, fighter["color"], accent=fighter["accent"])
        preview.anim_time = self.time
        preview.draw(self.canvas)
        details = [
            fighter["name"], fighter["style"], f"Speed: {fighter['speed']}",
            f"Attack: {7 + fighter['damage']}",
            f"Defense: {int(fighter['defense'] * 100)}%",
            f"Special: {fighter['special']}",
        ]
        for i, line in enumerate(details):
            color = (255, 227, 128) if i == 0 else (228, 230, 235)
            self.canvas.blit(self.font.render(line, True, color), (200, 94 + i * 19))
        self.canvas.blit(self.small_font.render("< LEFT / RIGHT >  ENTER: FIGHT  ESC: BACK", True, (170, 186, 200)), (125, 222))

    def draw_controls(self):
        self.draw_panel(12, 10, 456, 250)
        title = "CONTROLS & SKILLS  |  CONTROLS" if self.controls_page == "controls" else "CONTROLS & SKILLS  |  SKILLS"
        self.canvas.blit(self.font.render(title, True, (255, 220, 100)), (22, 14))
        if self.controls_page == "controls":
            self.canvas.blit(self.small_font.render("Select a binding, press Enter, then press the replacement key.", True, (170, 190, 205)), (22, 31))
            controls = list(self.player.controls.items())
            labels = {
                "left": "Move left", "right": "Move right", "jump": "Jump",
                "crouch": "Crouch", "light_punch": "Light / fast punch",
                "heavy_punch": "Heavy punch", "kick": "Kick / sweep",
                "block": "Block", "special": "Special", "ultimate": "Ultimate",
                "dash": "Dash",
            }
            for i, (action, key) in enumerate(controls):
                y = 51 + i * 16
                selected = i == self.controls_selection
                if selected:
                    pygame.draw.rect(self.canvas, (48, 62, 82), (20, y - 1, 285, 15))
                key_name = "PRESS KEY..." if self.binding_action == action else pygame.key.name(key).upper()
                label = f"{labels[action]:<22} {key_name}"
                self.canvas.blit(self.small_font.render(label, True, (255, 229, 140) if selected else (220, 225, 230)), (24, y))
            self.canvas.blit(self.small_font.render("Defaults: A/D move, W jump, S crouch, SPACE block, SHIFT dash", True, (120, 210, 220)), (22, 235))
            footer_text = "UP/DOWN select | ENTER rebind | TAB or C: skills | ESC: back"
        else:
            self.canvas.blit(self.small_font.render("All entries below are implemented combat moves.", True, (170, 190, 205)), (22, 31))
            for i, row in enumerate(SKILL_ROWS):
                kind, key, description, damage, cost, cooldown = row
                y = 50 + i * 15
                selected = i == self.skill_selection
                if selected:
                    pygame.draw.rect(self.canvas, (48, 62, 82), (20, y - 1, 204, 14))
                title = kind.replace("_", " ").upper()
                self.canvas.blit(self.small_font.render(f"{title:<15} {key:<10}", True, (255, 229, 140) if selected else (220, 225, 230)), (24, y))
            kind, key, description, damage, cost, cooldown = SKILL_ROWS[self.skill_selection]
            self.canvas.blit(self.font.render(kind.replace("_", " ").upper(), True, (255, 220, 100)), (244, 61))
            self.canvas.blit(self.small_font.render(f"KEY: {key}", True, (230, 230, 225)), (244, 81))
            self.canvas.blit(self.small_font.render(description, True, (220, 225, 230)), (244, 99))
            self.canvas.blit(self.small_font.render(f"DAMAGE: {damage}   STAMINA: {cost}", True, (230, 230, 225)), (244, 119))
            self.canvas.blit(self.small_font.render(f"COOLDOWN: {cooldown}", True, (230, 230, 225)), (244, 137))
            self.canvas.blit(self.small_font.render("UNLOCK: Available", True, (230, 230, 225)), (244, 155))
            self.preview.rect.topleft = (340, 174)
            self.preview.facing = 1
            self.preview.draw(self.canvas)
            footer_text = "UP/DOWN: preview move | TAB or C: controls | ESC: back"
        footer = self.small_font.render(footer_text, True, (150, 170, 185))
        self.canvas.blit(footer, (WIDTH // 2 - footer.get_width() // 2, 251))

    def draw_settings(self):
        self.draw_panel(44, 35, 392, 190)
        title = self.large_font.render("SETTINGS", True, (255, 220, 100))
        self.canvas.blit(title, (WIDTH // 2 - title.get_width() // 2, 55))
        difficulty = self.difficulties[self.difficulty_index]
        text = self.font.render(f"AI Difficulty:  < {difficulty} >", True, (230, 230, 220))
        self.canvas.blit(text, (WIDTH // 2 - text.get_width() // 2, 112))
        controls = self.small_font.render("A/D move  W jump  J/K punch  L kick  SPACE block  U/I powers", True, (180, 190, 200))
        self.canvas.blit(controls, (WIDTH // 2 - controls.get_width() // 2, 150))
        self.canvas.blit(self.small_font.render("Use LEFT/RIGHT to change difficulty. ESC returns.", True, (150, 170, 180)), (125, 182))

    def draw_center(self, text):
        rendered = self.large_font.render(text, True, (255, 240, 150))
        box = pygame.Rect(WIDTH // 2 - rendered.get_width() // 2 - 9, 102, rendered.get_width() + 18, 35)
        self.draw_panel(box.x, box.y, box.width, box.height, (20, 24, 36))
        self.canvas.blit(rendered, (WIDTH // 2 - rendered.get_width() // 2, 109))

    def draw_panel(self, x, y, width, height, color=(28, 34, 52)):
        pygame.draw.rect(self.canvas, color, (x, y, width, height))
        pygame.draw.rect(self.canvas, (116, 146, 174), (x, y, width, height), 1)
