<script lang="ts">
  import { innerHeight, scrollY } from "svelte/reactivity/window";
  import FloatingButton from "./FloatingButton.svelte";

  let { viewportThreshold = 1 }: { viewportThreshold?: number } = $props();
  const visible = $derived((innerHeight.current ?? 0) > 0 && (scrollY.current ?? 0) >= (innerHeight.current ?? 0) * viewportThreshold);

  function backToTop() {
    window.scrollTo({ top: 0, behavior: "instant" });
  }
</script>

{#if visible}
  <div class="back-to-top">
    <FloatingButton label="Back to top" onclick={backToTop}>
      <span class="control-icon i-material-symbols:expand-less" aria-hidden="true"></span>
    </FloatingButton>
  </div>
{/if}

<style>
  .back-to-top {
    z-index: 2;
    position: fixed;
    inset-block-end: max(0.5rem, env(safe-area-inset-bottom));
    inset-inline-start: max(0.5rem, env(safe-area-inset-left));
  }
</style>
