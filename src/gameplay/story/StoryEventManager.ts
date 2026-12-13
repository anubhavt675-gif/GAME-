import type { EventBus } from '@core/EventBus';
import type { WeatherMode } from '@world/weather/WeatherTypes';

export type StoryEventCategory = 'dispatch' | 'ambient' | 'weather' | 'mystery' | 'horror';

export interface DialogueEntry {
  id: string;
  speaker: string;
  role: string;
  text: string;
  durationS: number;
}

export interface LocationStoryTrigger {
  id: string;
  category: StoryEventCategory;
  minChapter: number;
  roadDistanceM: number;
  radiusM: number;
  minHour24?: number;
  maxHour24?: number;
  oneShot: boolean;
  dialogue?: DialogueEntry;
  weatherOverride?: WeatherMode;
  audioCue?: string;
}

export interface ChapterWorldChangeSpec {
  chapter: number;
  ambientFogScale: number;
  recommendedStartHour24?: number;
  recommendedWeather?: WeatherMode;
  enableMysteryCues: boolean;
}

export interface StoryExpansionFlags {
  /** Strictly disabled in standard release — reserved for future mystery & horror expansion. */
  horrorEventsEnabled: boolean;
  /** Disabled by default; enables optional atmospheric mystery radio hooks when opted in. */
  mysteryMissionsEnabled: boolean;
}

const DEFAULT_STORY_TRIGGERS: readonly LocationStoryTrigger[] = [
  {
    id: 'ch1-yard-welcome',
    category: 'dispatch',
    minChapter: 1,
    roadDistanceM: 65,
    radiusM: 45,
    oneShot: true,
    dialogue: {
      id: 'dlg-ch1-yard-exit',
      speaker: 'Uncle Rajesh',
      role: 'Sharma Transport Office Radio',
      text: 'Good to hear that old diesel roar again, Vikram. Follow NH-58 north for 5 km—Mr. Gupta is waiting at Rampur General Store.',
      durationS: 7.5,
    },
  },
  {
    id: 'ch1-toll-reminder',
    category: 'dispatch',
    minChapter: 1,
    roadDistanceM: 210,
    radiusM: 55,
    oneShot: true,
    dialogue: {
      id: 'dlg-ch1-toll',
      speaker: 'Uncle Rajesh',
      role: 'Dispatch Radio',
      text: 'Keep left through the NHAI FASTag lane ahead. Watch for local autos and buses on the foothill bends.',
      durationS: 6.5,
    },
  },
  {
    id: 'ch1-midway-radio',
    category: 'ambient',
    minChapter: 1,
    roadDistanceM: 2450,
    radiusM: 90,
    oneShot: true,
    dialogue: {
      id: 'dlg-ch1-midway',
      speaker: 'Mr. Ramesh Gupta',
      role: 'Rampur General Store',
      text: 'Vikram beta, we cleared the unloading bay right beside the store. Take the climb steady—no rush.',
      durationS: 6.5,
    },
  },
  {
    id: 'ch4-midnight-advisory',
    category: 'weather',
    minChapter: 4,
    roadDistanceM: 1200,
    radiusM: 90,
    minHour24: 20,
    maxHour24: 5,
    oneShot: true,
    dialogue: {
      id: 'dlg-ch4-night',
      speaker: 'Highway Control · NH-58',
      role: 'Night Dispatch',
      text: 'Fog advisory active past Pine Ridge. All heavy carriers keep low-beam headlights on and check air brakes.',
      durationS: 7.0,
    },
  },
  // Reserved future mystery hook — strictly gated by mysteryMissionsEnabled (false by default)
  {
    id: 'ch5-forgotten-milestone-hook',
    category: 'mystery',
    minChapter: 5,
    roadDistanceM: 4600,
    radiusM: 80,
    oneShot: true,
    dialogue: {
      id: 'dlg-ch5-static',
      speaker: 'Unknown Frequency · Ch. 7',
      role: 'Faint Radio Static',
      text: '...old bypass milestone 14... dispatch ledger incomplete...',
      durationS: 6.0,
    },
  },
];

/**
 * Modular story, dialogue, and road-event orchestrator.
 * Designed so future mystery and horror chapters can plug in location triggers,
 * dialogue beats, environmental audio cues, and chapter-based world modifiers
 * without rebuilding core simulation systems. All horror events remain disabled.
 */
export class StoryEventManager {
  private readonly eventBus: EventBus;
  private readonly triggers: LocationStoryTrigger[] = [...DEFAULT_STORY_TRIGGERS];
  private readonly firedTriggerIds = new Set<string>();
  private readonly dialogueQueue: DialogueEntry[] = [];

  private flags: StoryExpansionFlags = {
    horrorEventsEnabled: false,
    mysteryMissionsEnabled: false,
  };

  private activeChapter = 1;
  private activeDialogue: DialogueEntry | null = null;
  private activeDialogueRemainingS = 0;

  constructor(eventBus: EventBus) {
    this.eventBus = eventBus;
  }

  public getExpansionFlags(): StoryExpansionFlags {
    return { ...this.flags };
  }

  public setChapter(chapter: number): void {
    this.activeChapter = Math.max(1, Math.min(6, Math.round(chapter)));
  }

  public registerTrigger(trigger: LocationStoryTrigger): void {
    this.triggers.push(trigger);
  }

  public enqueueDialogue(entry: DialogueEntry): void {
    this.dialogueQueue.push(entry);
    if (!this.activeDialogue) {
      this.pumpDialogueQueue();
    }
  }

  public getActiveDialogue(): DialogueEntry | null {
    return this.activeDialogue;
  }

  public getChapterWorldModifier(chapter: number): ChapterWorldChangeSpec {
    switch (chapter) {
      case 4:
        return {
          chapter,
          ambientFogScale: 1.2,
          recommendedStartHour24: 22.25,
          recommendedWeather: 'LIGHT_RAIN',
          enableMysteryCues: false,
        };
      case 5:
        return {
          chapter,
          ambientFogScale: 1.35,
          recommendedStartHour24: 19.25,
          recommendedWeather: 'LIGHT_FOG',
          enableMysteryCues: this.flags.mysteryMissionsEnabled,
        };
      default:
        return {
          chapter,
          ambientFogScale: 1.0,
          enableMysteryCues: false,
        };
    }
  }

  public update(dt: number, roadDistanceM: number, hour24: number): void {
    if (this.activeDialogue) {
      this.activeDialogueRemainingS -= dt;
      if (this.activeDialogueRemainingS <= 0) {
        this.activeDialogue = null;
        this.pumpDialogueQueue();
      }
    }

    for (let i = 0; i < this.triggers.length; i++) {
      const trig = this.triggers[i]!;
      if (trig.oneShot && this.firedTriggerIds.has(trig.id)) continue;
      if (this.activeChapter < trig.minChapter) continue;

      // Enforce strict safety gates for future mystery/horror expansion
      if (trig.category === 'horror' && !this.flags.horrorEventsEnabled) continue;
      if (trig.category === 'mystery' && !this.flags.mysteryMissionsEnabled) continue;

      if (Math.abs(roadDistanceM - trig.roadDistanceM) > trig.radiusM) continue;
      if (!this.isWithinHourWindow(hour24, trig.minHour24, trig.maxHour24)) continue;

      if (trig.oneShot) {
        this.firedTriggerIds.add(trig.id);
      }
      if (trig.dialogue) {
        this.enqueueDialogue(trig.dialogue);
      }
    }
  }

  public resetSession(): void {
    this.firedTriggerIds.clear();
    this.dialogueQueue.length = 0;
    this.activeDialogue = null;
    this.activeDialogueRemainingS = 0;
  }

  private pumpDialogueQueue(): void {
    const next = this.dialogueQueue.shift() ?? null;
    this.activeDialogue = next;
    if (next) {
      this.activeDialogueRemainingS = next.durationS;
      this.eventBus.emit('story:dialogue', next);
    }
  }

  private isWithinHourWindow(hour24: number, minH?: number, maxH?: number): boolean {
    if (minH === undefined || maxH === undefined) return true;
    if (minH <= maxH) {
      return hour24 >= minH && hour24 <= maxH;
    }
    return hour24 >= minH || hour24 <= maxH;
  }
}
