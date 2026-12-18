declare module "virtual:block-help" {
  import type { BlockHelp, Lesson } from "../shared/model.ts";
  export const blockHelp: { blocks: BlockHelp[]; lessons: Lesson[] };
}
