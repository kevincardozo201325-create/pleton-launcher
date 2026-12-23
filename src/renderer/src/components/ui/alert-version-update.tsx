import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { RefreshCw, X } from "lucide-react";

interface AlertVersionUpdateProps {
  title: string;
  description: string;
  installLabel: string;
  laterLabel: string;
  closeLabel: string;
  installDisabled?: boolean;
  onInstall: () => void;
  onLater: () => void;
}

function AlertVersionUpdate({
  title,
  description,
  installLabel,
  laterLabel,
  closeLabel,
  installDisabled = false,
  onInstall,
  onLater,
}: AlertVersionUpdateProps) {
  return (
    <Alert
      className="w-[400px] max-w-[calc(100vw-44px)] bg-card"
      layout="complex"
      isNotification
      size="lg"
      action={
        <Button
          variant="ghost"
          className="group -my-1.5 -me-2 size-8 p-0 hover:bg-transparent"
          aria-label={closeLabel}
          onClick={onLater}
        >
          <X
            size={16}
            strokeWidth={2}
            className="opacity-60 transition-opacity group-hover:opacity-100"
          />
        </Button>
      }
    >
      <div className="flex gap-3">
        <div
          className="flex size-9 shrink-0 items-center justify-center rounded-full border border-border"
          aria-hidden="true"
        >
          <RefreshCw className="opacity-60" size={16} strokeWidth={2} />
        </div>
        <div className="flex grow flex-col gap-3">
          <div className="space-y-1">
            <p className="text-sm font-medium">{title}</p>
            <p className="text-sm text-muted-foreground">{description}</p>
          </div>
          <div className="flex gap-2">
            <Button size="sm" disabled={installDisabled} onClick={onInstall}>
              {installLabel}
            </Button>
            <Button size="sm" variant="link" onClick={onLater}>
              {laterLabel}
            </Button>
          </div>
        </div>
      </div>
    </Alert>
  );
}

export { AlertVersionUpdate };
export default AlertVersionUpdate;
