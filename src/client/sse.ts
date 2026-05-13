export type SseEvent = {
  event: string;
  data: unknown;
};

type EventHandler = (event: SseEvent) => void;

export function createSseDecoder(onEvent: EventHandler) {
  let buffer = "";

  function drain(completeOnly: boolean) {
    buffer = buffer.replace(/\r\n/g, "\n");
    let boundary = buffer.indexOf("\n\n");

    while (boundary !== -1) {
      const block = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      emitBlock(block, onEvent);
      boundary = buffer.indexOf("\n\n");
    }

    if (!completeOnly && buffer.trim()) {
      emitBlock(buffer, onEvent);
      buffer = "";
    }
  }

  return {
    push(chunk: string) {
      buffer += chunk;
      drain(true);
    },
    flush() {
      drain(false);
    }
  };
}

function emitBlock(block: string, onEvent: EventHandler) {
  const lines = block.split("\n");
  let event = "message";
  const dataLines: string[] = [];

  for (const line of lines) {
    if (line.startsWith("event:")) {
      event = line.slice("event:".length).trim();
    }
    if (line.startsWith("data:")) {
      dataLines.push(line.slice("data:".length).trimStart());
    }
  }

  if (dataLines.length === 0) return;
  const rawData = dataLines.join("\n");
  onEvent({ event, data: parseData(rawData) });
}

function parseData(rawData: string): unknown {
  try {
    return JSON.parse(rawData);
  } catch {
    return rawData;
  }
}
