import { after } from "next/server";

export function scheduleAfterResponse(
  callback: () => void | Promise<void>,
  label?: string,
): void {
  after(async () => {
    try {
      await callback();
    } catch (error) {
      console.error(
        JSON.stringify({
          event: "scheduleAfterResponse",
          action: label ?? "unknown",
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  });
}
