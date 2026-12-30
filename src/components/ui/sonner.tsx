import { Toaster as Sonner, type ToasterProps } from 'sonner';

export function Toaster({ ...props }: ToasterProps) {
  return (
    <Sonner
      theme="light"
      position="bottom-right"
      toastOptions={{
        classNames: {
          toast:
            'group toast bg-background text-foreground border border-border shadow-md rounded-lg text-sm',
          description: 'text-muted-foreground text-xs',
          actionButton: 'bg-primary text-primary-foreground rounded-md text-xs px-2.5 py-1',
          cancelButton: 'bg-muted text-muted-foreground rounded-md text-xs px-2.5 py-1',
        },
      }}
      {...props}
    />
  );
}
