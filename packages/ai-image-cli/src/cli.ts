import { runCli, withCommandOptions } from "@felixarntz/cli-utils";
import dotenv from "dotenv";
import {
  description as cropDescription,
  handler as cropHandler,
  name as cropName,
  options as cropOptions,
} from "./commands/crop";
import {
  description as editDescription,
  handler as editHandler,
  name as editName,
  options as editOptions,
} from "./commands/edit";
import {
  description as optimizeDescription,
  handler as optimizeHandler,
  name as optimizeName,
  options as optimizeOptions,
} from "./commands/optimize";
import {
  description as upscaleDescription,
  handler as upscaleHandler,
  name as upscaleName,
  options as upscaleOptions,
} from "./commands/upscale";

dotenv.config();

await runCli({
  commands: [
    withCommandOptions({
      command: {
        description: editDescription,
        handler: editHandler,
        name: editName,
        options: editOptions,
      },
      fileOptionNames: ["prompt"],
      promptForMissing: true,
    }),
    withCommandOptions({
      command: {
        description: cropDescription,
        handler: cropHandler,
        name: cropName,
        options: cropOptions,
      },
      promptForMissing: true,
    }),
    withCommandOptions({
      command: {
        description: optimizeDescription,
        handler: optimizeHandler,
        name: optimizeName,
        options: optimizeOptions,
      },
      promptForMissing: true,
    }),
    withCommandOptions({
      command: {
        description: upscaleDescription,
        handler: upscaleHandler,
        name: upscaleName,
        options: upscaleOptions,
      },
      promptForMissing: true,
    }),
  ],
  description:
    "CLI for editing, cropping, optimizing, and upscaling images using AI.",
  name: "ai-image",
});
