// The questions behind the license tests in the phone's Wallet (app/papers.mjs asks five of them, picked at random, answers shuffled).
// One a line: topic | question | right answer | wrong | wrong | wrong | why. A line starting with * is left out on an Australian server.
const T = s => s.trim().split('\n').map(l => { const us = l.startsWith('*'), [topic, q, ...r] = (us ? l.slice(1) : l).split('|').map(x => x.trim()); return { us, topic, q, a: r.slice(0, 4), why: r[4] }; });

export const BANK = {
  driver: T(`
Stop signs|What do you do at a stop sign?|Stop fully every time|Slow down and roll|Stop only for traffic|Honk and go|A stop sign always means a full stop.
Red lights|The light turns red as you reach it. What now?|Stop behind the line|Speed up|Stop in the crossing|Change lanes|Red means stop before the line.
Yellow lights|What does a steady yellow light mean?|Stop if you safely can|Speed up|Police only|The light is broken|Yellow warns you that red is next.
Flashing red|How do you treat a flashing red light?|Like a stop sign|Like a green light|Like a yellow light|Ignore it|Stop, look, then go when it is clear.
Flashing yellow|What does a flashing yellow light ask you to do?|Slow down and take care|Stop and wait|Turn around|Turn your lights off|It marks a place that needs extra care.
Sirens|A police car with lights and siren comes up behind you.|Pull over and stop|Race ahead|Brake hard in the lane|Keep going as normal|Clear the way and stop until it has passed.
Traffic stops|An officer pulls you over. What do you do?|Stay in the car, hands visible|Get out and walk over|Drive on slowly|Turn around and leave|Staying put with hands in view keeps everyone safe.
Following|How much space should you leave in good weather?|About three seconds|One car length|Half a second|None in slow traffic|Three seconds gives you time to react.
Wet roads|It starts to rain. What changes?|Slow down, leave more room|Drive faster to get home|Turn on hazards and speed up|Nothing changes|Tires grip less on a wet road.
Fog|Which lights do you use in thick fog?|Low beams|High beams|Hazards only|None|High beams bounce back off the fog.
High beams|When do you dim your high beams?|When a car comes toward you|Only in town|Never at night|When it rains only|High beams blind other drivers.
Seat belts|Who has to wear a seat belt?|Everyone in the car|Only the driver|Only children|Only front seats|Everyone needs a belt, front and back.
Phones|Your phone rings while you drive.|Ignore it or pull over|Answer it in your hand|Text back at a light|Put it on your lap|Looking at a phone takes your eyes off the road.
Drinking|How much can you safely drink before driving?|Nothing|Two drinks|One an hour|As much as you like|Any alcohol slows you down.
Tired drivers|You feel sleepy behind the wheel.|Stop and rest|Open a window|Turn up the music|Drive faster|Only rest fixes tiredness.
Crosswalks|Someone is crossing at a crosswalk.|Stop and let them cross|Honk so they hurry|Drive around them|Flash your lights|People on foot go first.
School zones|What do you do near a school?|Slow down and watch for kids|Keep your speed|Honk at every corner|Pass slower cars|Children can step out without looking.
*School buses|A school bus stops with red lights flashing.|Stop until the lights go off|Pass slowly|Honk and pass|Pass on the right|Children may be crossing.
Lane changes|What do you do before changing lanes?|Signal, mirrors, blind spot|Signal only|Just move over|Honk twice|Mirrors do not show everything.
Blind spots|How do you check a blind spot?|Look over your shoulder|Use the center mirror|Listen for cars|Flash your lights|Only a quick look shows that area.
Turn signals|When do you signal a turn?|Well before you turn|While you turn|After you turn|Only in traffic|Others need time to react.
Four-way stops|Two cars reach a four-way stop. Who goes first?|The one that got there first|The bigger car|The faster car|The louder car|First to stop is first to go.
Roundabouts|Who goes first at a roundabout?|Cars already in it|Cars coming in|The biggest car|Whoever honks|Give way, then join when there is a gap.
Railways|The crossing lights flash and the arm comes down.|Stop and wait|Drive around the arm|Speed across|Stop on the tracks|A train cannot stop for you.
Merging|How do you join a highway?|Match the speed, find a gap|Stop at the end of the ramp|Join at half speed|Force your way in|Matching speed makes merging smooth.
Missed exits|You miss your highway exit.|Take the next one|Back up|Turn around on the road|Stop in the lane|Backing up on a highway causes crashes.
Breakdowns|Your car breaks down on the highway.|Pull off, hazards on|Stop in the lane|Leave it and run across|Turn all lights off|Get out of traffic and be seen.
Crashes|You are in a crash. What comes first?|Stop and check for injuries|Drive home|Argue about blame|Delete your dashcam|You must stay and help.
Hit and run|You hit a parked car and nobody is there.|Leave your details|Drive away|Wait a week|Push it back|Leaving without details is a hit and run.
Speed limits|What does the speed limit tell you?|The fastest you may go|The speed you must go|The slowest you may go|A suggestion|In bad weather go slower than the limit.
*Right on red|Can you turn right on red?|After a full stop, if no sign bans it|Always, without stopping|Never|Only at night|Stop first and give way to everyone.
*Passing|A solid yellow line is on your side.|Do not pass|Pass quickly|Pass with hazards on|Pass on the right|A solid line on your side means no passing.
Skids|Your car starts to slide.|Ease off and steer where you want to go|Slam the brakes|Accelerate|Let go of the wheel|Gentle inputs get your grip back.
Tire blowouts|A tire bursts at speed.|Hold the wheel, slow down gently|Brake hard|Turn sharply|Speed up|Hard braking can spin the car.
Road work|You enter a road work zone.|Slow down and follow the signs|Pass the slow cars|Drive on the closed side|Honk at the workers|Workers are close to traffic.
Fire hydrants|Can you park in front of a fire hydrant?|No|Yes, for ten minutes|Yes, at night|Yes, with hazards on|Firefighters need it clear at all times.
Parked police|A police car is stopped at the roadside with lights on.|Slow down and move over|Stop next to it|Speed past|Honk to say hello|Give the officers space.
Cyclists|You want to pass a bicycle.|Give it plenty of room|Pass close and fast|Honk behind it|Push it to the side|Riders can swerve without warning.
Papers|What do officers ask for at a stop?|License and registration|Your phone|Your house keys|A receipt|Keep both ready in your Wallet.
Broken lights|The traffic light is completely dark.|Treat it as a four-way stop|Drive straight through|Wait for police|Turn around|Everyone stops, then takes turns.`),

  firearm: T(`
First rule|How do you treat every gun?|As if it is loaded|As if it is empty|Like a toy|However you like|Most accidents happen with a gun someone thought was empty.
Muzzle|Where do you point the muzzle?|In a safe direction|At a friend, as a joke|At your foot|Wherever is easy|If it goes off, nobody gets hurt.
Trigger finger|Where is your finger before you shoot?|Off the trigger|On the trigger|Behind the trigger|On the muzzle|Touch the trigger only when you are ready to fire.
Your target|What do you check before you fire?|The target and what is behind it|Only the target|The time|Who is watching|Bullets can go through a target.
Being handed a gun|Someone hands you a gun and says it is empty.|Check it yourself|Trust them|Pull the trigger to see|Look down the barrel|Always check it with your own eyes.
Unloading|What comes out first when you unload a pistol?|The magazine|The round in the chamber|The barrel|The sights|Magazine first, then clear the chamber.
Chamber|The magazine is out. Is the gun empty?|Not until you check the chamber|Yes|Only if it is new|Only at home|A round can still be in the chamber.
Storage|How do you store a gun at home?|Unloaded and locked up|Under a pillow|On the table|In an open drawer|Locked away from children and thieves.
Ammunition|Where do you keep ammunition?|Locked, apart from the gun|In the gun|In the kitchen|In the sun|Keeping them apart prevents accidents.
Misfires|You pull the trigger and nothing happens.|Keep it pointed safely and wait|Look down the barrel|Shake it|Hand it to someone|The round can still go off late.
Jams|Your gun jams at the range.|Point it downrange, then unload|Turn around and ask|Hit it|Look into the muzzle|Keep it pointed safely the whole time.
Ears and eyes|What do you wear at a range?|Ear and eye protection|Sunglasses only|A hat only|Nothing special|Shots harm your hearing and can throw debris.
Cease fire|Someone calls cease fire.|Stop at once|Finish your magazine|Reload|Leave the range|Anyone can call it and everyone stops.
Traffic stops|You carry a gun and get pulled over.|Tell the officer, keep hands still|Reach for it|Hide it|Say nothing and grab it|Calm words and still hands keep everyone safe.
Alcohol|Can you handle a gun after drinking?|No|After one drink|At home only|If it is unloaded|Alcohol slows your judgment.
Lending|A friend without a permit asks to borrow your gun.|Say no|Lend it for a day|Lend it unloaded|Sell it quietly|Only a permit holder may carry it.
Lost guns|Your gun is stolen. What do you do?|Report it to police right away|Wait a week|Buy another|Tell nobody|Police need its details at once.
Self defense|When may you use deadly force?|When a life is in danger|To stop a thief running away|During an argument|To scare someone|It is the last choice, to protect a life.
Brandishing|You wave a gun to win an argument. What is that?|A crime|Self defense|Fine if unloaded|A warning|Threatening someone with a gun is a crime.
Warning shots|Should you fire a warning shot?|No|Yes, into the air|Yes, at the ground|Yes, twice|Every bullet lands somewhere.
Celebrating|Can you fire into the air to celebrate?|No, never|On holidays|In the country|With blanks and bullets|A falling bullet can kill.
Kids|A child asks to see your gun.|Keep it locked away|Hand it over|Let them hold it loaded|Leave it on the table|Children should never reach a gun.
Cleaning|What do you do before cleaning a gun?|Unload it and check twice|Load it|Oil the trigger|Take a photo|Many accidents happen while cleaning.
Permit|What does your permit let you do?|Buy and carry a registered gun|Shoot anywhere|Act as police|Sell guns|It does not give you police powers.
Suspended permits|Your permit is suspended. Can you carry?|No|Yes, at home|Yes, hidden|Yes, at night|You wait until it is reinstated.
Buying|Where do you buy a gun legally?|A licensed gun store|A parking lot|A stranger online|From a car trunk|Stores check your permit first.
Serial numbers|Someone sells a gun with the number scratched off.|Do not buy it, tell police|Buy it cheap|Paint over it|Scratch it more|A removed number is a crime.
Public places|Can you carry into a courthouse?|No|Yes, hidden|Yes, unloaded|Yes, on weekends|Guns are banned in secure buildings.
Private property|A store sign says no guns.|Leave the gun out|Hide it better|Ignore it|Argue with staff|Owners set the rules on their property.
Holsters|What should a holster cover?|The trigger|Only the grip|The sights|Nothing|A covered trigger cannot be pulled by accident.
Safety switch|The safety is on. Is the gun safe?|Still treat it as loaded|Completely safe|Safe to point at people|Safe to drop|A safety can fail.
Dropped guns|You drop your gun.|Let it fall|Catch it in the air|Kick it|Grab the trigger|Grabbing at it can pull the trigger.
After a shooting|You used your gun in self defense. What next?|Call 911 and stay|Go home|Hide the gun|Post about it|Get help and wait for police.
Police arriving|Officers arrive and you hold a gun.|Put it down, follow orders|Point it at them|Run|Put it in your pocket|They do not know who you are yet.
Flat surfaces|Why not shoot at water or rock?|Bullets bounce|It is too loud|It is boring|It wears the gun|A ricochet can come back or hit someone.`),

  hunt: T(`
License|When do you carry your hunting license?|Every time you hunt|Only on weekends|Only in summer|Never|An officer can ask to see it.
Seasons|When can you hunt deer?|In the open season|Any day|Only at Christmas|When you are hungry|Seasons protect animals while they breed.
Permission|You want to hunt on private land.|Ask the owner first|Just walk in|Go at night|Climb the fence|Without permission it is trespassing.
Orange|Why do hunters wear blaze orange?|So other hunters see them|Deer like it|To stay warm|For photos|People see it, deer barely do.
Your target|You see something move in the bushes.|Wait until you are sure what it is|Shoot|Throw a rock|Shoot low|Never shoot at movement or sound.
Behind the target|What do you check before the shot?|What is behind the animal|The weather|Your phone|Your watch|A bullet can travel for miles.
Roads|Can you shoot from a road?|No|Yes, if it is empty|Yes, from the car|Yes, at dawn|It puts drivers in danger.
Vehicles|Can you shoot from a moving vehicle?|No|Yes, slowly|Yes, off the road|Yes, with a friend driving|It is dangerous and against the law.
Bag limits|What is a bag limit?|The most animals you may take|The size of your bag|A weight limit|A fee|Limits keep the numbers healthy.
Tags|What do you do right after taking a deer?|Tag it|Take a selfie|Hide it|Drive home fast|The tag shows it was taken legally.
Night|Can you hunt deer with a spotlight at night?|No|Yes, with a permit photo|Yes, from a truck|Yes, near town|Spotlighting is poaching.
Shot placement|Where do you aim?|At the vital area|At the legs|At the head from far away|Anywhere|A clean shot ends it quickly.
Wounded animals|You hit an animal and it runs.|Wait, then track it|Leave it|Shoot again blindly|Go home|You owe it a quick end.
Tree stands|What do you wear in a tree stand?|A safety harness|A heavy coat|Loose boots|Nothing special|Falls are a common hunting injury.
Climbing|How do you get your gun into a stand?|Raise it unloaded on a rope|Carry it loaded|Throw it up|Hold it in your teeth|A loaded gun can go off as you climb.
Fences|You need to cross a fence with a gun.|Unload it first|Hold it by the muzzle|Lean it loaded on the wire|Jump over with it|One slip can fire it.
Telling someone|What do you tell someone before you go?|Where you hunt, when you are back|Nothing|Your shot count|Your password|Help knows where to look.
Alcohol|Can you drink while hunting?|No|One beer|After lunch|When it is cold|Alcohol and guns never mix.
Poaching|What is poaching?|Taking animals illegally|Cooking eggs|Hunting with a dog|Hunting early in season|It means loss of your license and a fine.
Reporting|You see someone poaching.|Call it in with a description|Confront them alone|Join in|Ignore it|Officers handle it safely.
Officers|A game officer walks up to you.|Unload, show your license|Walk away|Hide your deer|Point your gun|They check licenses, tags and guns.
Protected animals|An animal is protected. Can you hunt it?|No|Yes, once|Yes, in winter|Yes, if it is close|Protected means never.
Unsure|You cannot tell which animal it is.|Do not shoot|Shoot and check|Ask online first|Shoot near it|If you do not know, you do not shoot.
Houses|A house stands behind the deer.|Do not take the shot|Shoot quickly|Aim higher|Shoot twice|Keep well away from homes.
Groups|You hunt in a group. What do you agree first?|Everyone’s safe zone of fire|Who drives|Lunch|The music|Everyone must know where others are.
Moving around|You walk past other hunters.|Call out calmly|Sneak by|Shoot in the air|Make deer sounds|Let them know you are a person.
Waste|What do you do with the meat?|Use it, do not waste it|Leave it|Throw it in the river|Burn it|Wasting game is illegal in most places.
Lost|You get lost in the woods.|Stay put and call for help|Keep walking all night|Fire at random|Split up|Staying in place makes you easier to find.
Weather|A thunderstorm rolls in while you are in a tree.|Climb down and take shelter|Climb higher|Stay and wait|Hold your gun up|Tall trees draw lightning.
Baiting|Can you put out food to lure animals?|Only where the rules allow it|Always|Only at night|Only for bears|Many places ban it.
Young animals|You see a doe with fawns.|Leave them alone|Shoot the doe|Take the fawn home|Chase them|The young depend on her.
Trash|What do you do with empty shells and trash?|Take them with you|Bury them|Leave them|Throw them in water|Leave the land as you found it.
Dogs|Your dog comes hunting. What does it wear?|A bright vest or collar|A brown coat|Nothing|A deer costume|Others must see it is not game.
Fire|Before you leave your campfire, what do you do?|Put it out until it is cold|Leave it burning|Add wood|Cover it with leaves|Embers can start a wildfire.
Selling|Can you sell wild deer meat to a restaurant?|No|Yes, for cash|Yes, on Sundays|Yes, if it is fresh|Selling wild game is illegal in most places.`),

  fish: T(`
License|Who has to have a fishing license?|Anyone fishing in public water|Only boat owners|Only tourists|Nobody|Keep it on you while you fish.
Size limits|You catch a fish under the size limit.|Put it back|Keep it|Stretch it|Sell it|Small fish need time to breed.
Bag limits|You reached your daily limit.|Stop keeping fish|Keep going quietly|Give some away and go on|Hide the extra|The limit counts for the whole day.
Releasing|How do you hold a fish you will release?|With wet hands|With dry gloves|By the eyes|By the tail, swinging|Dry hands strip off its protective slime.
Seasons|A kind of fish is out of season.|Leave it alone or release it|Keep one|Fish at night|Use bigger bait|Seasons protect fish while they spawn.
Fishing line|What do you do with old line?|Take it home and bin it|Throw it in the water|Leave it on the bank|Burn it|Birds and turtles get tangled in it.
Life jackets|When do you wear a life jacket on a boat?|The whole time|Only in storms|Never|Only when swimming|Most people who drown were not wearing one.
Casting|What do you check before you cast?|Who is behind you|Your phone|The time|Your hat|A hook can hurt someone badly.
Hooks|Why use barbless hooks?|They are easier to remove|They catch more|They are heavier|They are louder|The fish is hurt less when you let it go.
Dynamite|Can you fish with explosives?|No, never|Only in lakes|With a permit|On your birthday|It kills everything around.
Nets|Can you use a big net in a public lake?|Not unless the rules allow it|Always|At night|If it is small fish|Most public water is rod and line only.
Private ponds|You find a pond on private land.|Ask the owner first|Fish quickly|Go at night|Climb the gate|Without permission it is trespassing.
Bait|What do you do with leftover live bait?|Bin it, not in the water|Dump it in the lake|Leave it on the dock|Feed it to ducks|Bait can bring new species into a lake.
Moving fish|Can you move live fish to another lake?|No|Yes, a few|Yes, at night|Yes, small ones|It can wreck the other lake.
Officers|An officer asks to see your catch.|Show it and your license|Throw it back in fast|Walk off|Say it is private|They check size and limits.
Deep hooks|The fish swallowed the hook.|Cut the line close and release|Pull hard|Leave it on the bank|Shake the fish|Pulling does more harm than the hook.
Storms|You see lightning while fishing.|Leave the water right away|Hold your rod up|Stay under a tree|Fish faster|A rod draws lightning.
Ice|You want to fish on ice. What first?|Check how thick it is|Jump on it|Drive on it|Light a fire on it|Thin ice breaks without warning.
Trash|You leave your spot. What do you leave behind?|Nothing|Your bottles|Your bait box|Old hooks|Take everything home.
Crowded banks|Someone already fishes in your spot.|Find room further along|Cast over them|Move their gear|Stand next to them|Give others space.
Boats|A boat comes close to your line.|Reel in|Cast at it|Cut their engine|Swim out|A line can wrap around the propeller.
Swimmers|People are swimming nearby.|Move and fish elsewhere|Cast between them|Ask them to leave|Use a bigger hook|Hooks and swimmers do not mix.
Protected fish|You hook a protected fish.|Release it at once, in the water|Take it home|Weigh it on the dock|Keep it for a photo|Keep it wet and let it go.
Photos|You want a photo before letting it go.|Keep it quick and close to water|Lay it on the road|Take ten minutes|Hold it by the gills|A fish out of water cannot breathe.
Selling|Can you sell your catch on this license?|No|Yes, to friends|Yes, on weekends|Yes, if it is big|Selling needs a commercial license.
Lending|Can a friend fish on your license?|No, it is only yours|Yes, for a day|Yes, if you watch|Yes, under one hour|Everyone needs their own.
Unattended rods|You leave for lunch. Your rod?|Reel it in|Leave it cast|Tie it to a tree|Ask a duck to watch|An unattended line can trap an animal.
Hook injuries|A hook is deep in your hand.|Get medical help|Rip it out|Ignore it|Push it deeper and go on|A doctor removes it safely.
Rivers|The river rises fast. What do you do?|Get to high ground|Wade across|Keep casting|Sit on a rock|Fast water can sweep you away in seconds.
Waders|Why wear a belt on waders?|It keeps water out if you fall|It looks good|It holds fish|It keeps you warm|Filled waders drag you down.
Fish gills|Where should you never hold a live fish?|By the gills|Under the belly|By the lower lip|Around the tail|Gills are how it breathes.
Closed water|A sign says no fishing.|Fish somewhere else|Fish fast|Turn the sign around|Fish at night|Signs protect fish and people.
Oil|You see oil or dead fish in the water.|Report it|Keep fishing|Take the fish home|Light it|Officials need to know right away.
Bridges|Can you fish from any bridge?|Only where it is allowed|Always|Only at rush hour|Only if you are quick|Many bridges ban it because of traffic.
Alcohol|You drive the fishing boat. How much can you drink?|Nothing|Two beers|A six pack|Until you feel it|Boating drunk is a crime like driving drunk.`),

  boat: T(`
Life jackets|How many life jackets do you need aboard?|One for each person|One for the boat|Two in total|None in calm water|Everyone needs one that fits.
Captain drinking|How much may the driver of a boat drink?|Nothing|Two drinks|One an hour|No limit on water|Boating drunk is a crime.
Meeting head on|Two motorboats meet head on.|Both turn to the right|Both turn left|Speed up|The bigger one stops|Each passes on the other’s left side.
Crossing|A boat crosses from your right.|Give way to it|Speed up|Honk and go|Turn toward it|The boat on the right goes first.
Overtaking|You pass a slower boat.|Keep clear of it|It has to move|Pass within arm’s reach|Make big waves|The one passing stays out of the way.
Sailboats|A sailboat under sail crosses your path.|Give way|Take the right of way|Pass in front|Honk until it stops|Motorboats usually give way to sail.
Red buoys|You come back to harbor. Red buoys go on your|Right|Left|Either side|Behind you only|Red, right, returning.
Green lights|Which side shows a green light at night?|Right side|Left side|The back|The top|Green is starboard, the right side.
Red lights|Which side shows a red light at night?|Left side|Right side|The back|The front only|Red is port, the left side.
Port|Which side is port?|Left, facing forward|Right, facing forward|The back|The front|Port and left both have four letters.
Bow|What is the bow?|The front of the boat|The back|The engine|The anchor|The back is the stern.
No wake|What does a no wake zone mean?|Go as slow as you can|Go fast to clear it|Stop forever|No swimming|Waves damage docks and tip small boats.
Man overboard|Someone falls into the water.|Point at them and throw a float|Speed away|Jump in at once|Turn the lights off|Never lose sight of them.
Propellers|A swimmer comes near the back of the boat.|Turn the engine off|Rev it|Back up|Honk|A propeller can kill.
Fuel fumes|What do you do before starting an inboard engine?|Run the blower and sniff for gas|Light a match|Pour in water|Rev it|Trapped fumes can explode.
Refueling|You are refueling at the dock.|Engine off, nobody smoking|Engine running|Smoke at the back|Fill in the dark by lighter|One spark is enough.
Fire|A fire starts on board. Where do you aim the extinguisher?|At the base of the flames|At the smoke|At the sky|At the engine cover only|Sweep side to side at the base.
Capsized|Your boat turns over but floats.|Stay with it|Swim for shore|Take off your life jacket|Dive under it|A boat is easier to spot than a head.
Distress|Which radio channel is for emergencies?|Channel 16|Channel 1|Channel 99|Channel 40|Coast guards listen to channel 16.
Mayday|When do you call Mayday?|When lives are in danger|When you are lost in fog|When fuel is low|To say hello|It is for life threatening trouble only.
Weather|What do you check before you leave?|The weather forecast|The news|Your hair|The score|Storms build fast on open water.
Storms|A storm catches you on the water.|Slow down, jackets on, head in|Go faster|Anchor by the stern|Stand up to look|Take waves at an angle and find shelter.
Float plan|What is a float plan?|Telling someone where you go|A type of boat|A swimming move|A dock map|Someone knows when to call for help.
Overloading|Too many people want to get on.|Stick to the limit on the plate|Let them all on|Put them on the roof|Go faster|Overloaded boats tip over.
Standing|People stand up in a small boat.|Ask them to sit|Speed up|Turn sharply|Join them|Standing is how people fall out.
Night|You sail at night. What do you turn on?|Navigation lights|Nothing|Headphones|The horn only|Others need to see which way you go.
Divers|You see a red flag with a white stripe.|Divers below, stay clear|A race|Free parking|Shark warning|Slow down and keep your distance.
Anchoring|Which end do you anchor from?|The bow|The stern|The side|The motor|Anchoring from the stern can sink you.
Horn signals|What do five short blasts mean?|Danger|Hello|Turning left|Party time|It means I do not understand or danger.
Kill switch|What does the engine cutoff cord do?|Stops the engine if you fall|Starts the engine|Raises the anchor|Turns on lights|Clip it to yourself every time.
Cold water|You fall into cold water. What first?|Float and control your breathing|Swim hard|Take off your clothes|Shout under water|Cold shock passes in about a minute.
Carbon monoxide|Why not sit at the back by a running engine?|The fumes can kill|It is loud|It gets wet|It is slow|You cannot smell carbon monoxide.
Accidents|You hit another boat.|Stop, help, swap details|Leave|Turn off your lights|Blame the waves|You must stop, the same as on the road.
Registration|What does your hull number do?|Shows who the boat belongs to|Shows its speed|Is its price|Nothing|Police use it to look up a boat.
Wildlife|You see dolphins ahead.|Slow down and keep away|Chase them|Feed them|Steer through|Boats injure animals every day.
Bridges|You go under a low bridge.|Check your height first|Speed up|Stand up|Close your eyes|Know how tall your boat is.`),

  biz: T(`
License|When do you need a business license?|Before you open|After a year|Only if you are rich|Never|You cannot trade without one.
Renewing|Your license is about to run out.|Renew it on time|Wait for a fine|Close the doors|Open a second one|An expired license stops your business.
Receipts|A customer asks for a receipt.|Give them one|Refuse|Charge extra|Write it on their hand|Receipts protect you both.
Taxes|What do you do with the tax you owe?|Set it aside and pay it|Spend it|Hide it|Forget it|Unpaid tax grows with late fees.
Profit|What is profit?|What is left after costs|All the money coming in|Your loan|Your rent|Income minus costs is profit.
Wages|When do you pay your staff?|On the day you agreed|When you feel like it|Once a year|Only in tips|Late pay loses you good people.
Hiring|What can you ask at a job interview?|About their experience|Their religion|If they plan to have kids|Their politics|Stick to questions about the job.
Discrimination|Can you refuse to hire someone over their race?|No, it is illegal|Yes, it is your shop|Yes, quietly|Only small shops|The law protects everyone.
Safety|The floor is wet. What do you do?|Put up a sign and dry it|Leave it|Turn off the lights|Lock customers in|You are responsible if someone falls.
Fire exits|Boxes block your fire exit.|Move them now|Leave them until Monday|Paint them|Lock the exit|Exits stay clear at all times.
Inspectors|An inspector comes by.|Let them in and answer honestly|Lock the door|Offer them money|Hide|Offering money is bribery.
Bribes|An official asks you for cash to look away.|Refuse and report it|Pay|Pay half|Offer lunch|Paying a bribe is a crime too.
Prices|The shelf says $5, the till says $8.|Charge the price on the shelf|Charge $8|Charge $13|Close early|Customers pay the price you show.
False ads|Can you advertise things you do not have?|No|Yes, to get people in|On weekends|If it is close|That is false advertising.
Refunds|You sold something broken.|Fix it, swap it or refund it|Say no|Block the customer|Sell it again|Broken goods are on the seller.
Records|How long do you keep your records?|Several years|A day|Until lunch|You do not need them|You need them when tax questions come.
Counterfeit|Someone offers you fake brand goods.|Do not buy them|Sell them cheap|Hide the labels|Buy a few|Selling fakes is a crime.
Fake money|You think a bill is fake.|Do not pass it on, call police|Give it as change|Burn it|Spend it elsewhere|Passing it on makes it your crime.
Robbery|Someone robs your store.|Stay calm, hand over the money|Fight|Chase them by car|Lock them in|No money is worth a life.
After a robbery|The robber has left. What next?|Lock up and call 911|Clean everything|Follow them|Open as normal|Do not touch what they touched.
Insurance|What does business insurance do?|Pays for damage and accidents|Brings customers|Pays your taxes|Sets your prices|One fire can end a business without it.
Contracts|What do you do before signing a contract?|Read all of it|Sign fast|Read the title|Let a friend sign|Once signed, you are bound by it.
Partners|You start with a partner. What do you need?|A written agreement|A handshake|Matching shirts|Nothing|Writing it down avoids fights later.
Loans|What is interest?|The cost of borrowing|Free money|A tax refund|A kind of rent|You pay back more than you borrowed.
Personal money|Should you mix business and personal money?|No, keep them apart|Yes, it is easier|Only on payday|Only in cash|Separate accounts keep the books clear.
Customers|A customer is shouting.|Stay calm and listen|Shout back|Push them out|Ignore them|A calm voice settles most problems.
Trespass|Someone refuses to leave your store.|Ask once more, then call police|Hit them|Lock them in|Follow them home|Let officers remove them.
Shoplifting|You see someone stealing.|Note a description, call police|Tackle them|Take their phone|Chase their car|Things can be replaced, people cannot.
Age limits|Someone young wants to buy alcohol.|Ask for ID|Sell it|Guess their age|Charge double|No ID, no sale.
Privacy|You have your customers’ addresses.|Keep them private|Sell them|Post them|Hang them up|People trusted you with them.
Opening hours|You change your opening hours.|Tell customers clearly|Say nothing|Change the clock|Close for good|People plan around your hours.
Slow weeks|Money is tight. What do you cut last?|Safety|Spare signs|Free snacks|New chairs|Saving on safety costs more later.
Monopoly|Rivals agree in secret to set the same price.|It is illegal price fixing|Smart business|Good manners|A sale|Competition keeps prices fair.
Moving|You move to a new address.|Update your license|Tell nobody|Open a new business|Remove your sign|Your license has to show the right address.
Staff accidents|A worker gets hurt on the job.|Get help, then write it down|Send them home alone|Take it from their pay|Ignore it|Care first, then the report.
Selling up|You close the business. What do you do last?|Pay your bills and staff|Vanish|Change your name|Keep the keys|Debts do not close with the doors.`),
};
