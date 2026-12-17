<script>
  let { rows = 6 } = $props();
</script>
<div aria-busy="true">
  {#each Array(rows) as _}
    <div class="sk-row"><span class="a skeleton"></span><span class="l"><i class="skeleton"></i><i class="skeleton"></i></span></div>
  {/each}
</div>
