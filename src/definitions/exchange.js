export const exchangeRules=Object.freeze({
 minimumStanding:-10, minimumSpread:.06, baseSpread:.20, scarcityPremium:.35,treatyStanding:12,offerLimit:8,contractLimit:24,historyLimit:120,
 invitationReviewDays:14,invitationLifetime:42,invitationLimit:12,
 intervals:Object.freeze([30,60,90]),defaultInterval:30,crew:2
});
export const roadLevels=Object.freeze([
 {id:'road-track',knowledge:'route-surveying',hours:24,name:'Track',pace:1.2,capacity:1.1,logs:2,stone:6,visits:4},
 {id:'road-grade',knowledge:'road-construction',hours:48,name:'Graded road',pace:1.5,capacity:1.25,logs:3,stone:14}
]);
export const administrationRules=Object.freeze({knowledge:'charters',defaultReserveWorkers:4,interval:12,maxActions:20});
