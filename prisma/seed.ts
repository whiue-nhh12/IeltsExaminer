import {PrismaClient} from "@prisma/client";
const db=new PrismaClient();
const rows: Array<[number,string,string,string]>=[
[1,"Work","Do you work or are you a student?",""],[1,"Work","What do you enjoy most about your work or studies?",""],[1,"Work","What would you like to do in the future?",""],
[1,"Hometown","Where is your hometown?",""],[1,"Hometown","What do you like about living there?",""],[1,"Hometown","Has your hometown changed much?",""],
[1,"Daily routine","What is your daily routine like?",""],[1,"Daily routine","Are your weekends different from weekdays?",""],[1,"Daily routine","What part of the day do you enjoy most?",""],
[1,"Technology","What technology do you use every day?",""],[1,"Technology","Do you prefer calling or texting?",""],[1,"Technology","Has technology changed how you study?",""],
[1,"Food","What kind of food do you enjoy?",""],[1,"Food","Do you like cooking?",""],[1,"Food","Is there a food you disliked as a child?",""],
[2,"A memorable journey","Describe a journey you remember well.","where you went; who you went with; what you did; why you remember it"],
[2,"A helpful person","Describe a person who helped you.","who the person is; when they helped you; what they did; how you felt"],
[2,"A useful skill","Describe a skill you learned.","what it is; when you learned it; how you learned it; why it is useful"],
[2,"A special place","Describe a place you enjoy visiting.","where it is; what it looks like; what you do there; why you like it"],
[2,"A memorable gift","Describe a gift you received.","what it was; who gave it to you; when you got it; why it was memorable"],
[2,"A book or film","Describe a book or film you enjoyed.","what it was about; when you experienced it; what you liked; who you would recommend it to"],
[2,"A goal","Describe a goal you achieved.","what the goal was; how you worked towards it; what was difficult; how you felt"],
[2,"A celebration","Describe a celebration you enjoyed.","what was celebrated; where it happened; who was there; why you enjoyed it"],
[3,"A memorable journey","Why do people enjoy travelling?",""],[3,"A memorable journey","How can tourism affect local communities?",""],[3,"A memorable journey","Do you think people travel more now than before?",""],
[3,"A helpful person","Why do people volunteer to help others?",""],[3,"A helpful person","Should schools teach children to help their communities?",""],[3,"A helpful person","How has technology changed how people help each other?",""],
[3,"A useful skill","Which skills are most valuable in the workplace?",""],[3,"A useful skill","Should people keep learning throughout their lives?",""],[3,"A useful skill","How can schools help students develop practical skills?",""],
[3,"A special place","Why are public spaces important in cities?",""],[3,"A special place","How can cities protect historic places?",""],[3,"A special place","Do people need access to nature?",""],
[3,"A celebration","How have celebrations changed in recent years?",""],[3,"A celebration","Why do traditions matter to communities?",""],[3,"A celebration","Should public holidays be different in each country?",""],
[3,"A memorable gift","Why do people give gifts to each other?",""],[3,"A memorable gift","Are handmade gifts more meaningful than expensive gifts?",""],[3,"A memorable gift","How has online shopping changed gift-giving?",""],
[3,"A book or film","Why do people enjoy stories?",""],[3,"A book or film","How can films influence society?",""],[3,"A book or film","Are people's reading habits changing?",""],
[3,"A goal","Why do people set long-term goals?",""],[3,"A goal","How can schools help students develop ambition?",""],[3,"A goal","Do people today have different goals from previous generations?",""]
];
async function main(){await db.user.upsert({where:{email:"guest@local.test"},update:{},create:{id:"guest",email:"guest@local.test",name:"Guest"}});for(const [part,topic,prompt,bullets] of rows){if(!await db.question.findFirst({where:{part,topic,prompt}}))await db.question.create({data:{part,topic,prompt,cueCardBullets:bullets||null}});}}
main().finally(()=>db.$disconnect());
