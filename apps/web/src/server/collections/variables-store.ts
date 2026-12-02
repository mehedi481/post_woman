import "server-only";
import type { Prisma } from "@post-woman/database";
import type { VariableInput } from "@post-woman/shared";
import { aad, encrypt } from "@/server/crypto";
import { AppError } from "@/server/errors";
import { createId } from "@/server/ids";
import { storeVariableValue } from "./secure-fields";

type Tx = Prisma.TransactionClient;

export function assertUniqueKeys(inputs: VariableInput[]) {
  const seen = new Set<string>();
  for (const v of inputs) {
    if (seen.has(v.key))
      throw new AppError("VALIDATION_FAILED", `Duplicate variable name "${v.key}"`);
    seen.add(v.key);
  }
}

/**
 * Replaces the variable list of an environment or collection inside a transaction.
 * Rows are matched by id; missing rows are deleted; per-user current values are updated
 * only for the acting user.
 */
export async function replaceVariables(
  tx: Tx,
  target:
    { kind: "environment"; environmentId: string } | { kind: "collection"; collectionId: string },
  inputs: VariableInput[],
  ctx: { workspaceId: string; userId: string; canWriteShared: boolean },
) {
  assertUniqueKeys(inputs);
  const existing =
    target.kind === "environment"
      ? await tx.environmentVariable.findMany({ where: { environmentId: target.environmentId } })
      : await tx.collectionVariable.findMany({ where: { collectionId: target.collectionId } });
  const byId = new Map(existing.map((v) => [v.id, v]));
  const keepIds = new Set<string>();

  // Free up keys first so renames/swaps don't violate the unique (parent, key) index.
  if (ctx.canWriteShared) {
    for (const v of existing) {
      const incoming = inputs.find((i) => i.id === v.id);
      if (!incoming || incoming.key !== v.key) {
        const tmpKey = `__tmp_${v.id}`;
        if (target.kind === "environment")
          await tx.environmentVariable.update({ where: { id: v.id }, data: { key: tmpKey } });
        else await tx.collectionVariable.update({ where: { id: v.id }, data: { key: tmpKey } });
      }
    }
  }

  for (const [position, input] of inputs.entries()) {
    const prev = input.id ? byId.get(input.id) : undefined;
    let variableId: string;
    if (ctx.canWriteShared) {
      const values = storeVariableValue(input, prev, ctx.workspaceId);
      const data = {
        key: input.key,
        ...values,
        isSecret: input.isSecret,
        enabled: input.enabled,
        description: input.description ?? null,
        position,
      };
      if (prev) {
        variableId = prev.id;
        if (target.kind === "environment")
          await tx.environmentVariable.update({ where: { id: prev.id }, data });
        else await tx.collectionVariable.update({ where: { id: prev.id }, data });
      } else {
        variableId = createId();
        if (target.kind === "environment") {
          await tx.environmentVariable.create({
            data: { id: variableId, environmentId: target.environmentId, ...data },
          });
        } else {
          await tx.collectionVariable.create({
            data: { id: variableId, collectionId: target.collectionId, ...data },
          });
        }
      }
    } else {
      // Viewers may only set their own current values on existing variables.
      if (!prev) continue;
      variableId = prev.id;
    }
    keepIds.add(variableId);

    if (input.currentValue !== undefined) {
      const where =
        target.kind === "environment"
          ? {
              userId_environmentVariableId: {
                userId: ctx.userId,
                environmentVariableId: variableId,
              },
            }
          : {
              userId_collectionVariableId: { userId: ctx.userId, collectionVariableId: variableId },
            };
      if (input.currentValue === null) {
        await tx.variableCurrentValue.deleteMany({
          where: {
            userId: ctx.userId,
            ...(target.kind === "environment"
              ? { environmentVariableId: variableId }
              : { collectionVariableId: variableId }),
          },
        });
      } else {
        const valueEnc = encrypt(input.currentValue, aad.currentValue(ctx.userId, ctx.workspaceId));
        await tx.variableCurrentValue.upsert({
          where,
          update: { valueEnc },
          create: {
            userId: ctx.userId,
            valueEnc,
            ...(target.kind === "environment"
              ? { environmentVariableId: variableId }
              : { collectionVariableId: variableId }),
          },
        });
      }
    }
  }

  if (ctx.canWriteShared) {
    const remove = existing.filter((v) => !keepIds.has(v.id)).map((v) => v.id);
    if (remove.length) {
      if (target.kind === "environment")
        await tx.environmentVariable.deleteMany({ where: { id: { in: remove } } });
      else await tx.collectionVariable.deleteMany({ where: { id: { in: remove } } });
    }
  }
}
