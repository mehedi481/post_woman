"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { DYNAMIC_VARIABLES, type VariableView } from "@post-woman/shared";
import { api, keys, useEnvironments } from "@/features/collections/lib/api";

export type VariableScopeLabel = "Global" | "Collection" | "Environment" | "Dynamic";

export interface VariableInfo {
  /** Display value; null when hidden (secret you can't read) or for dynamic variables. */
  value: string | null;
  scope: VariableScopeLabel;
  /** Name of the environment or collection the value comes from. */
  source: string;
  secret: boolean;
  /** You have no access to this secret's value. */
  hidden: boolean;
  /** True when your private current value overrides the shared initial value. */
  fromCurrentValue: boolean;
  description?: string;
}

function addLayer(
  out: Map<string, VariableInfo>,
  vars: VariableView[] | undefined,
  scope: VariableScopeLabel,
  source: string,
) {
  for (const v of vars ?? []) {
    if (!v.enabled) continue;
    const current = v.currentValue;
    const value = current ?? v.initialValue;
    out.set(v.key, {
      value,
      scope,
      source,
      secret: v.isSecret,
      hidden: v.redacted && current === null,
      fromCurrentValue: current !== null,
    });
  }
}

/**
 * Client-side preview of variable values for the active context, using the same precedence
 * as the server (Global < Collection < Environment). Script-local variables only exist at run
 * time and are not shown. Used for highlighting and hover hints only — resolution for sending
 * always happens on the server.
 */
export function useVariableValues(
  workspaceId: string,
  environmentId: string | null,
  collectionId: string | null,
) {
  const envs = useEnvironments(workspaceId);
  const globalsId = envs.data?.find((e) => e.kind === "GLOBALS")?.id ?? null;

  const globals = useQuery({
    queryKey: keys.environment(globalsId ?? ""),
    queryFn: () => api.environment(globalsId!),
    enabled: !!globalsId,
  });
  const env = useQuery({
    queryKey: keys.environment(environmentId ?? ""),
    queryFn: () => api.environment(environmentId!),
    enabled: !!environmentId,
  });
  const collection = useQuery({
    queryKey: keys.collection(collectionId ?? ""),
    queryFn: () => api.collection(collectionId!),
    enabled: !!collectionId,
  });

  return useMemo(() => {
    const map = new Map<string, VariableInfo>();
    addLayer(map, globals.data?.variables, "Global", "Globals");
    if (collectionId)
      addLayer(
        map,
        collection.data?.variables,
        "Collection",
        collection.data?.name ?? "Collection",
      );
    if (environmentId)
      addLayer(map, env.data?.variables, "Environment", env.data?.name ?? "Environment");
    return {
      lookup(name: string): VariableInfo | null {
        const dynamic = DYNAMIC_VARIABLES[name];
        if (name.startsWith("$") && dynamic) {
          return {
            value: null,
            scope: "Dynamic",
            source: "Generated on send",
            secret: false,
            hidden: false,
            fromCurrentValue: false,
            description: dynamic.description,
          };
        }
        return map.get(name) ?? null;
      },
      environmentName: environmentId ? (env.data?.name ?? null) : null,
    };
  }, [globals.data, env.data, collection.data, collectionId, environmentId]);
}
