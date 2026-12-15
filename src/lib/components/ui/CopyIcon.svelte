<script lang="ts">
  let { copied, failed }: { copied: boolean; failed: boolean } = $props();
</script>

{#key failed ? "error" : copied}
  <span
    class={[
      "control-icon icon-change",
      failed && "copy-error i-material-symbols:warning-outline",
      !failed && (copied ? "i-material-symbols:check" : "i-material-symbols:content-copy-outline"),
    ]}
    aria-hidden="true"
  ></span>
{/key}

<style>
  .copy-error {
    color: var(--red-2);
  }
</style>
