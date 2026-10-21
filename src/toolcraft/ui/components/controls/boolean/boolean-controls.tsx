"use client";

import * as React from "react";

import { ControlFieldLabel } from "../../control-layout";
import { Checkbox, Field, Switch } from "../../primitives";

type BooleanControlBaseProps = {
  checked: boolean;
  disabled?: boolean;
  name: string;
  onCheckedChange?: (checked: boolean) => void;
  showLabel?: boolean;
};

export type SwitchControlProps = BooleanControlBaseProps;
export type CheckboxControlProps = BooleanControlBaseProps;

function useBooleanControlValue({
  checked,
  onCheckedChange,
}: {
  checked: boolean;
  onCheckedChange?: (checked: boolean) => void;
}): [boolean, (checked: boolean) => void] {
  const [currentChecked, setCurrentChecked] = React.useState(checked);

  React.useEffect(() => {
    setCurrentChecked(checked);
  }, [checked]);

  return [
    currentChecked,
    (nextChecked: boolean) => {
      setCurrentChecked(nextChecked);
      onCheckedChange?.(nextChecked);
    },
  ];
}

export function SwitchControl({
  checked,
  disabled = false,
  name,
  onCheckedChange,
  showLabel = true,
}: SwitchControlProps): React.JSX.Element {
  const [currentChecked, updateChecked] = useBooleanControlValue({ checked, onCheckedChange });

  return (
    // Posta: the Figma panel design puts the label (and its help) on the left
    // and the switch at the row's end.
    <Field className="h-fit justify-start py-1" orientation="horizontal" style={{ gap: 8 }}>
      {showLabel ? <ControlFieldLabel textClassName="opacity-90">{name}</ControlFieldLabel> : null}
      <Switch
        aria-label={name}
        checked={currentChecked}
        className="ml-auto"
        disabled={disabled}
        onCheckedChange={updateChecked}
        size="default"
      />
    </Field>
  );
}

export function CheckboxControl({
  checked,
  disabled = false,
  name,
  onCheckedChange,
  showLabel = true,
}: CheckboxControlProps): React.JSX.Element {
  const [currentChecked, updateChecked] = useBooleanControlValue({ checked, onCheckedChange });

  return (
    <Field className="h-fit justify-start py-1" orientation="horizontal" style={{ gap: 8 }}>
      <Checkbox
        aria-label={showLabel ? undefined : name}
        checked={currentChecked}
        disabled={disabled}
        onCheckedChange={(nextChecked) => updateChecked(nextChecked === true)}
      />
      {showLabel ? <ControlFieldLabel textClassName="opacity-90">{name}</ControlFieldLabel> : null}
    </Field>
  );
}
