import type FlowCardTrigger from 'homey/lib/FlowCardTrigger';
import type { HomeyInstance } from './HomeyTypes';
import { error, log } from './LogManager';

interface ICardList {
  [key: string]: FlowCardTrigger;
}

export class TriggerManager<Triggers> {
  private enabled: boolean;
  private cards: ICardList;
  private wrapper: Triggers;

  constructor(homey: HomeyInstance, functions: string[]) {
    this.enabled = true;
    this.wrapper = {} as Triggers;
    this.cards = {};

    for (const id of functions) {
      try {
        log(`Registering trigger: ${id}`);
        this.cards[id] = homey.flow.getTriggerCard(id);
        (this.wrapper as any)[id] = async (tokens: any) => {
          if (!this.enabled) {
            return;
          }
          await this.cards[id].trigger(tokens);
        };
      } catch (err) {
        error(`Failed to register trigger card ${id}: ${err}`);
      }
    }
  }

  public get(): Triggers {
    return this.wrapper;
  }

  public enable() {
    log('Enabling all triggers');
    this.enabled = true;
  }
  public disable() {
    log('Disabling all triggers');
    this.enabled = false;
  }
}
