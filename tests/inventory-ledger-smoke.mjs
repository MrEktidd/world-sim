import assert from 'node:assert/strict';

// Narrow browser regression: clock-driven table updates must not destroy
// interactive catalogue controls on an unchanged page of the ledger.
export async function checkInventoryLedger(browser,url){
 const page=await browser.newPage({viewport:{width:1280,height:760},locale:'en-US',serviceWorkers:'block'});
 try{
  await page.route('**/tests/inventory-ledger-fixture',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="en"><body></body></html>'}));
  await page.goto(url+'/tests/inventory-ledger-fixture');
  const result=await page.evaluate(async()=>{
   const [{inventoryPanel},{registry,isPlayerResource},{formatScaledQuantity}]=await Promise.all([
    import('/src/game-ui/economy.js'),import('/src/resources/registry.js'),import('/src/simulation/quantity.js')]);
   const goods=[...registry.definitions.values()].filter(r=>isPlayerResource(r.id)&&r.components.storage).map(r=>r.id);
   const inventory={id:'inventory:test',holderId:'test',ownerId:'self',profile:'warehouse',goods:Object.fromEntries(goods.map(id=>[id,10])),reservations:{}};
   const root=inventoryPanel([inventory],{transit:new Map()});document.body.append(root);
   const links=()=>[...root.querySelectorAll('tbody .ledger-item-link')];
   const first=links()[0],id=first.dataset.catalogueRef.split('/').at(-1);
   const field=(link,key)=>link.closest('tr').querySelector('[data-field="'+key+'"]');
   first.focus();
   const next={...inventory,goods:{...inventory.goods,[id]:21},reservations:{test:{resourceId:id,amount:1}}};
   root.updateInventories([next],new Map([[id,2]]));
   const preserved=first===links()[0]&&first===document.activeElement;
   const exact=['stored','available','reserved','transit'].every((key,i)=>field(first,key).textContent===formatScaledQuantity(id,[21,20,1,2][i]));
   const currentPage=links().map(el=>el.dataset.catalogueRef);
   root.hidden=true;root.updateInventories([inventory],new Map());root.hidden=false;
   const hiddenPreserved=links()[0]===first&&field(first,'stored').textContent===formatScaledQuantity(id,10)&&field(first,'reserved').classList.contains('ledger-zero');
   const search=root.querySelector('input[type=search]');search.value=registry.definitions.get(id).name;search.dispatchEvent(new Event('input'));
   const filtered=links().length<currentPage.length&&links().some(el=>el.dataset.catalogueRef===first.dataset.catalogueRef);
   search.value='';search.dispatchEvent(new Event('input'));
   const sort=root.querySelector('[aria-label="Sort inventory"]');sort.value='mass';sort.dispatchEvent(new Event('change'));
   const reordered=links().some((el,i)=>el.dataset.catalogueRef!==currentPage[i]);
   root.querySelector('.ledger-pagination button:last-child').click();
   const pageTwo=links().map(el=>el.dataset.catalogueRef);
   root.updateInventories([inventory],new Map());
   const paginated=links().map(el=>el.dataset.catalogueRef).every((ref,i)=>ref===pageTwo[i])&&pageTwo.length>0;
   const small=inventoryPanel([{...inventory,goods:{stone:10,tools:10,'dried-apples':10}}],{transit:new Map()});document.body.append(small);
   const stone=small.querySelector('[data-catalogue-ref="good/stone"]');
   small.updateInventories([{...inventory,goods:{stone:11,tools:10,'dried-apples':10}}],new Map());
   const smallPreserved=stone===small.querySelector('[data-catalogue-ref="good/stone"]')&&field(stone,'stored').textContent===formatScaledQuantity('stone',11);
   return {preserved,exact,hiddenPreserved,filtered,reordered,paginated,smallPreserved};
  });
  assert.deepEqual(result,Object.fromEntries(Object.keys(result).map(key=>[key,true])));
  console.log('PASS Inventory ledger preserves catalogue links and live values across clock, visibility, filters, sorting and pagination.');
 }finally{await page.close();}
}
