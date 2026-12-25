// The campaign buttons now live in Settings, not in the map header.
export async function campaignAction(page,id,activate=control=>control.click()){
 const action=page.locator('#'+id);
 if(id==='project-save'){
  // Preserve the active management/inspection page for ordinary quick saves.
  await page.keyboard.press('Control+s');
  return;
 }
 if(!await action.isVisible())await activate(page.locator('[data-workspace=settings]'));
 await activate(action);
}
export async function showCampaignActions(page){
 if(!await page.locator('#campaign-actions').isVisible())
  await page.locator('[data-workspace=settings]').click();
}
