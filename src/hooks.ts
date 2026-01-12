import { showFailureToast } from "@raycast/utils";
import { useState, useTransition } from "react";

export function useLazyState<T>(defaultValue: T) {
  const [isPending, startTransition] = useTransition();
  const [state, _setState] = useState(defaultValue);

  const setState = async (promise: Promise<T>) => {
    startTransition(async () => {
      try {
        const value = await promise;
        _setState(value);
      } catch (error) {
        showFailureToast(error, {
          title: "Could not load data",
        });
      }
    });
  };

  return [isPending, state, setState] as const;
}
