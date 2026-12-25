import data from "./data.json" with { type: "json" };
import settings from "../settings.json" with { type: "json" };

export const message = `${data.message} from ${settings.source}`;
