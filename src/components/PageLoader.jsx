import { Loader2 } from "lucide-react";

function PageLoader({ fullScreen = true }) {
  return (
    <div
      className={`flex flex-col items-center justify-center ${
        fullScreen ? "min-h-[50vh]" : "min-h-[400px] py-12"
      }`}
    >
      <Loader2 className="w-8 h-8 text-primary animate-spin" />
      <span className="text-muted-foreground mt-4 text-sm">Loading...</span>
    </div>
  );
}

export default PageLoader;
