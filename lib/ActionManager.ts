import type { HomeyInstance } from './HomeyTypes';
import { error, log } from './LogManager';

export class ActionManager<Handler> {
  constructor(homey: HomeyInstance, handler: Handler) {
    const ids = Object.keys(handler);
    log(`Registering ${ids.length} actions`);
    for (const id of ids) {
      try {
        homey.flow.getActionCard(id).registerRunListener(async (args: any) => (handler as any)[id](args));
      } catch (err) {
        error(`Failed to register action card ${id}: ${err}`);
      }
    }
  }
}
