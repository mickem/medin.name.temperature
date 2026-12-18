/**
 * Decorator for async methods: logs a rejected promise with the method name, then rethrows it.
 */
export function Catch(): any {
  return (target: any, propertyKey: string, descriptor: PropertyDescriptor) => {
    const originalMethod = descriptor.value;
    descriptor.value = function (...args: any[]) {
      return originalMethod.apply(this, args).catch((err: any) => {
        console.error(`A fault occurred in ${propertyKey}:`, err);
        throw err;
      });
    };
    return descriptor;
  };
}
